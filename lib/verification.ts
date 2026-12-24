/**
 * Bio-code verification of a clipper's social account, shared by the website
 * (verifySocialAccount in lib/actions.ts) and the Discord Verify button,
 * which calls that same action.
 *
 * YouTube is read through the YouTube Data API; Instagram and TikTok through
 * an Apify profile scrape (lib/apify.ts). Every automated check is rate
 * limited per account (migration 034's bio_checked_at), because each one
 * spends paid Apify credit or YouTube quota. X has no automated source and
 * stays with manual review.
 */
import { revalidatePath } from "next/cache";
import { createServiceClient } from "./supabase/service";
import { verifyYouTubeAccount } from "./youtube";
import { alreadyOwnedMessage, codeInBio, isIssuedCode, isUniqueViolation, verifiedByAnotherUser } from "./account-ownership";
import { BIO_CHECK_COOLDOWN_SECONDS, PLATFORM_LABELS, type Platform } from "./types";
import type { ProfileLookup, ScrapedPlatform } from "./apify";

export type VerifyResult =
  | { ok: true }
  | { ok: false; reason: string; manual?: boolean; waiting?: boolean; waitSeconds?: number };

export type PendingAccount = {
  platform: Platform;
  handle: string;
  verification_code: string;
  verification_requested_at: string | null;
};

/** How long after a code is issued before a scraped bio check may run:
 *  time to add it to the bio, and for the platform to serve the new bio. */
const BIO_CHECK_WAIT_MS = 3 * 60 * 1000;
/** Apify's own time limit for one profile scrape (it stops the run there). */
const PROFILE_LOOKUP_SECONDS = 120;
/** How long a scraped check holds the cooldown while it runs: the lookup
 *  limit plus margin. If the function dies mid-check, the hold expires. */
const BIO_CHECK_HOLD_MS = (PROFILE_LOOKUP_SECONDS + 60) * 1000;

/** Verification results are written with the service role: since migration
 *  021, users can't set verified/follower_count/platform_user_id on their own
 *  rows. Callers still scope every write by id AND user_id. */
function verificationDb() {
  const svc = createServiceClient();
  if (!svc) throw new Error("Verification is temporarily unavailable. Please try again shortly.");
  return svc;
}

/** Run the right automated check for a pending account the caller owns. */
export async function verifyPendingAccount(userId: string, id: string, acct: PendingAccount): Promise<VerifyResult> {
  // Only codes Wondeed issued are accepted. Checked first, so every platform
  // path (YouTube, Instagram, TikTok, X) is covered.
  if (!isIssuedCode(acct.verification_code)) {
    return { ok: false, manual: true, reason: "This account's verification code isn't valid. Remove the account on the Accounts page and add it again to get a new code." };
  }
  // One account, one owner: whoever could edit the bio may have since lost it.
  // Checked before the paid bio check, so a taken handle costs nothing.
  if (await verifiedByAnotherUser(verificationDb(), acct.platform, acct.handle, userId)) {
    return { ok: false, manual: true, reason: alreadyOwnedMessage(acct.handle) };
  }
  if (acct.platform === "instagram" || acct.platform === "tiktok") {
    return verifyScrapedAccount(userId, id, acct, acct.platform);
  }
  if (acct.platform !== "youtube") {
    return {
      ok: false,
      manual: true,
      reason:
        "Automated bio checks cover YouTube, Instagram and TikTok. X doesn't offer a way to read bios automatically, so add the code to your bio and our team verifies it by hand.",
    };
  }
  // YouTube API calls spend a daily quota, so they get the same cooldown.
  const blocked = await bioCheckBlocked(id, userId, acct.verification_code);
  if (blocked) return blocked;
  const result = await verifyYouTubeAccount(acct.handle, acct.verification_code);
  if (!result.ok) return { ok: false, reason: result.reason };
  return markVerified(id, userId, acct.handle, {
    follower_count: result.channel.subscribers,
    platform_user_id: result.channel.channelId,
  });
}

/** Instagram / TikTok: scrape the bio once the code has been out for
 *  BIO_CHECK_WAIT_MS, at most once per cooldown. */
async function verifyScrapedAccount(
  userId: string,
  id: string,
  acct: PendingAccount,
  platform: ScrapedPlatform
): Promise<VerifyResult> {
  const label = PLATFORM_LABELS[platform];
  const requestedAt = acct.verification_requested_at ? new Date(acct.verification_requested_at).getTime() : 0;
  const elapsed = Date.now() - requestedAt;
  if (elapsed < BIO_CHECK_WAIT_MS) {
    const waitSeconds = Math.ceil((BIO_CHECK_WAIT_MS - elapsed) / 1000);
    return {
      ok: false,
      waiting: true,
      waitSeconds,
      reason: `The automatic bio check unlocks in about ${Math.max(1, Math.ceil(waitSeconds / 60))} minute(s). Make sure ${acct.verification_code} is in your ${label} bio.`,
    };
  }

  const blocked = await bioCheckBlocked(id, userId, acct.verification_code, BIO_CHECK_HOLD_MS);
  if (blocked) return blocked;
  const { fetchProfile } = await import("./apify");
  const profile = await fetchProfile(platform, acct.handle, PROFILE_LOOKUP_SECONDS).finally(() => releaseBioCheck(id));
  if (profile.status !== "ok") return { ok: false, reason: lookupFailedMessage(profile, acct, label) };
  if (!codeInBio(profile.bio, acct.verification_code)) {
    return {
      ok: false,
      reason: `We read the bio of ${acct.handle} but ${acct.verification_code} isn't in it yet. Save your bio on ${label} with the code, then try again (${label} can take a minute to show the new bio).`,
    };
  }
  return markVerified(id, userId, acct.handle, {
    follower_count: profile.followers ?? 0,
    // The platform's numeric account id survives a rename; the username doesn't.
    platform_user_id: profile.platformUserId ?? profile.username ?? acct.handle,
  });
}

/** What to tell the clipper when the profile couldn't be read. The exact
 *  cause (bad token, no credit, timeout) is already in the server log. */
function lookupFailedMessage(profile: Exclude<ProfileLookup, { status: "ok" }>, acct: PendingAccount, label: string): string {
  if (profile.status === "not_found") {
    return `We couldn't find ${acct.handle} on ${label}. Check the spelling: remove this account and add it again with the exact username from your profile.`;
  }
  if (profile.status === "empty") {
    return `We can't see a bio for ${acct.handle} yet: ${label} only shows it to us next to a public video. Make sure the account is public and has at least one video, then try again.`;
  }
  return `Our checker couldn't load ${acct.handle} just now. This is on our side, not yours: keep ${acct.verification_code} in your bio and try again in a minute. If it keeps failing, our team will verify it by hand.`;
}

let warnedNoCooldownColumn = false;

/**
 * Server-side cooldown for the automated bio check: one per
 * BIO_CHECK_COOLDOWN_SECONDS per account. The claim is one atomic update, so
 * double clicks and parallel website/Discord presses run a single check.
 * holdMs moves the stamp into the future while a slow check runs, so a second
 * press can't start a second paid run; releaseBioCheck() then sets it to now
 * and the cooldown counts from the end of the check.
 * Returns the reply to send when the check must not run now, else undefined.
 */
async function bioCheckBlocked(id: string, userId: string, code: string, holdMs = 0): Promise<VerifyResult | undefined> {
  const db = verificationDb();
  const cooldownMs = BIO_CHECK_COOLDOWN_SECONDS * 1000;
  const cutoff = new Date(Date.now() - cooldownMs).toISOString();
  const { data, error } = await db
    .from("social_accounts")
    .update({ bio_checked_at: new Date(Date.now() + holdMs).toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .or(`bio_checked_at.is.null,bio_checked_at.lt.${cutoff}`)
    .select("id");
  if (error) {
    // Only a missing column (migration 034 not run yet) lets the check run
    // without a cooldown; any other error must not open up paid checks.
    const missingColumn = error.code === "42703" || error.code === "PGRST204";
    if (!missingColumn) {
      console.error("[verify] cooldown claim failed:", error.message);
      return { ok: false, reason: "Verification is busy right now. Please try again in a minute." };
    }
    if (!warnedNoCooldownColumn) console.error("[verify] bio check cooldown off: run migration 034");
    warnedNoCooldownColumn = true;
    return undefined;
  }
  if ((data ?? []).length > 0) return undefined;
  const { data: row } = await db.from("social_accounts").select("bio_checked_at").eq("id", id).maybeSingle();
  const last = (row as { bio_checked_at: string | null } | null)?.bio_checked_at;
  const lastMs = last ? new Date(last).getTime() : Date.now();
  if (lastMs > Date.now()) {
    return { ok: false, waiting: true, waitSeconds: 60, reason: `A check of your bio is already running. Keep ${code} in your bio; we'll look again shortly.` };
  }
  const waitSeconds = Math.max(1, Math.ceil((cooldownMs - (Date.now() - lastMs)) / 1000));
  return { ok: false, waiting: true, waitSeconds, reason: `Checking again in ${waitSeconds}s. Keep ${code} in your bio.` };
}

/** End the hold taken by bioCheckBlocked: the cooldown starts now. */
async function releaseBioCheck(id: string): Promise<void> {
  const { error } = await verificationDb().from("social_accounts").update({ bio_checked_at: new Date().toISOString() }).eq("id", id);
  // A missing column (migration 034 not run) has nothing to release.
  if (error && error.code !== "42703" && error.code !== "PGRST204") {
    console.error("[verify] couldn't release the bio check hold:", error.message);
  }
}

/** Mark the account verified. Migration 034's unique index refuses a second
 *  owner if two verifications of one handle race past the earlier check. */
async function markVerified(
  id: string,
  userId: string,
  handle: string,
  found: { follower_count: number; platform_user_id: string }
): Promise<VerifyResult> {
  const { error } = await verificationDb()
    .from("social_accounts")
    .update({ verified: true, verified_at: new Date().toISOString(), ...found })
    .eq("id", id)
    .eq("user_id", userId);
  if (isUniqueViolation(error)) return { ok: false, manual: true, reason: alreadyOwnedMessage(handle) };
  if (error) {
    console.error("[verify] marking verified failed:", error.message);
    return { ok: false, reason: "We found your code but couldn't save the result. Please try again." };
  }
  revalidatePath("/dashboard/accounts");
  return { ok: true };
}
