"use server";


import { attempt } from "./action-result";
import { detectPlatform } from "./clip-platform";
import { classifyFreshness, freshnessRejection, parsePostedAt } from "./clip-freshness";
import { mediaKey } from "./media-key";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import { createServiceClient } from "./supabase/service";
import { BIO_CHECK_COOLDOWN_SECONDS, PLATFORM_LABELS, type Platform, type PayoutMethod } from "./types";
import { cleanHandle, ilikeExact } from "./handle";
import { alreadyOwnedMessage, isUniqueViolation, verifiedByAnotherUser } from "./account-ownership";
import {
  extractYouTubeVideoId,
  resolveVideoOwner,
  verifyYouTubeAccount,
} from "./youtube";

async function authed() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new Error("Demo mode: connect Supabase to enable this action.");
  }
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, userId: user.id };
}


/** How long after a verification code is issued before the automated bio
 *  check may run. Gives the clipper time to add the code to their bio and
 *  bounds Apify spend on instant re-clicks. */
const BIO_CHECK_WAIT_MS = 3 * 60 * 1000;

/** Reject malformed URLs before they reach platform-specific parsing. */
function assertValidClipUrl(url: string): void {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error(`That doesn't look like a link: "${url}". Paste the full URL of your post.`);
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error(`That doesn't look like a link: "${url}". Paste the full URL of your post.`);
  }
  if (!detectPlatform(url)) {
    throw new Error(
      `We can't use this link: "${url}". Paste a TikTok, Instagram, YouTube, or X post URL.`
    );
  }
}

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function makeVerificationCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return `CF-${s}`;
}

const norm = (h: string) => h.replace(/^@/, "").toLowerCase();

/** Verification results are written with the service role: since migration
 *  021, users can't set verified/follower_count/platform_user_id on their own
 *  rows. Callers still scope every write by id AND user_id. */
function verificationDb() {
  const svc = createServiceClient();
  if (!svc) throw new Error("Verification is temporarily unavailable. Please try again shortly.");
  return svc;
}

/** Submit clip URLs to a campaign. Every link must come from one of the
 *  user's verified accounts for that platform, and every clip waits in
 *  `pending_review` until an admin approves it (Wondeed model: approval
 *  for everything). Returns { inserted } or throws. */
async function uploadClips__impl(campaignId: string, urls: string[]) {
  const { supabase, userId } = await authed();
  const clean = Array.from(new Set(urls.map((u) => u.trim()).filter(Boolean))).slice(0, 25);
  if (clean.length === 0) throw new Error("No URLs provided.");

  // Discord gate: clippers must link Discord and be in the Wondeed server
  // before posting. This check is the gate: the DB trigger (migration 023)
  // skips service-role writes, which is how the clips are inserted below.
  const { ensureCanPost } = await import("./discord/link");
  await ensureCanPost(userId);

  // Suspended clippers cannot upload.
  const { data: profile } = await supabase
    .from("profiles")
    .select("status")
    .eq("id", userId)
    .single();
  if ((profile as any)?.status === "suspended") {
    throw new Error("Your account is suspended. You cannot upload new clips while suspended.");
  }

  // The server action is the trust boundary: never trust the client-supplied
  // campaignId. Campaigns are publicly readable, so this check is cheap.
  const { data: campaign, error: campaignError } = await supabase
    .from("campaigns")
    .select("id, status, brand_id, platforms")
    .eq("id", campaignId)
    .single();
  if (campaignError || !campaign) throw new Error("Campaign not found.");
  if ((campaign as any).status !== "active") {
    throw new Error("This campaign is not accepting clips right now.");
  }
  // Join gate: the clipper must have joined this campaign. Eligibility is
  // enforced at join time (lib/eligibility.ts); the UI hides uploads for
  // non-members, but this server action is the trust boundary — enforce here.
  const { data: membership } = await supabase
    .from("campaign_members")
    .select("user_id")
    .eq("user_id", userId)
    .eq("campaign_id", (campaign as any).id)
    .maybeSingle();
  if (!membership) {
    throw new Error("Join this campaign before uploading clips.");
  }
  // Platform gate: each clip's platform must be in the campaign's allowed list.
  {
    const allowed = (campaign as any).platforms as string[] | null;
    if (allowed && allowed.length > 0) {
      for (const u of urls) {
        const detected = detectPlatform(u);
        if (detected && !allowed.includes(detected)) {
          throw new Error(`This campaign only accepts ${allowed.join(", ")} clips.`);
        }
      }
    }
  }

  // Balance gate: don't accept clips when the brand has $0 available.
  // brand_topups/payouts are not clipper-readable under RLS, so the
  // service-role client does the sums. FAIL CLOSED: if the service client
  // is unavailable, reject the upload rather than silently skipping the check.
  const { createServiceClient } = await import("./supabase/service");
  const svc = createServiceClient();
  if (!svc) {
    throw new Error("Upload verification unavailable — please try again in a moment.");
  }
  {
    const { data: topups } = await svc.from("brand_topups").select("amount").eq("brand_id", (campaign as any).brand_id);
    const funded = (topups ?? []).reduce((s: number, t: any) => s + Number(t.amount ?? 0), 0);
    // Paid, requested, and earned but not yet requested (migration 033).
    const { data: spent, error: spentError } = await svc.rpc("brand_committed", {
      p_brand: (campaign as any).brand_id,
    });
    if (spentError) throw new Error("We couldn't check this campaign's funds. Please try again.");
    if (funded - Number(spent ?? 0) <= 0) {
      throw new Error("This campaign's brand is out of funds — clips can't be accepted right now.");
    }
  }

  const { data: accounts } = await supabase
    .from("social_accounts")
    .select("platform, handle, platform_user_id")
    .eq("user_id", userId)
    .eq("verified", true);
  const verified = accounts ?? [];
  if (verified.length === 0) {
    throw new Error("Connect and verify a social account first — clips must come from a verified account.");
  }
  const byPlatform = (p: Platform) => verified.filter((a: any) => a.platform === p);

  type Prepared = { url: string; platform: Platform; mediaKey: string; verified: boolean; handle: string; status: string; postedAt: Date | null; igStats?: { views: number | null; likes: number | null; comments: number | null } };
  const prepared: Prepared[] = [];
  // Freshness rule: only posts published within 24 h before submitting count.
  // Checked as each link is prepared, so a stale first link fails before we
  // pay for the lookups on the rest. A post whose date couldn't be read
  // ("unknown") is accepted and held for the admin, who sees a "post date
  // unchecked" badge; the scan backfills it after approval.
  const accept = (found: Omit<Prepared, "mediaKey" | "verified">, verified = false) => {
    const key = mediaKey(found.platform, found.url);
    if (!key) {
      throw new Error(
        `That isn't a link to a single post: "${found.url}". Open the post and copy its own link, not a profile or share link.`
      );
    }
    const p: Prepared = { ...found, mediaKey: key, verified };
    const reason = freshnessRejection(classifyFreshness(p.postedAt, new Date()));
    if (reason) throw new Error(`${reason} (${p.url})`);
    prepared.push(p);
  };
  for (const url of clean) {
    assertValidClipUrl(url);
    const platform = detectPlatform(url)!;
    // TikTok/X view tracking isn't built — reject before any platform handling.
    if (platform === "tiktok" || platform === "x") {
      throw new Error("TikTok/X tracking isn't live yet — upload from YouTube, Instagram instead.");
    }
    const mine = byPlatform(platform);
    if (mine.length === 0) {
      throw new Error(
        `No verified ${PLATFORM_LABELS[platform]} account. Verify one on the Accounts page before uploading ${PLATFORM_LABELS[platform]} links.`
      );
    }
    // Note: TikTok/X URLs are rejected above (tracking not built for them), so
    // only YouTube and Instagram reach the author-matching branches below.
    if (platform === "youtube") {
      const videoId = extractYouTubeVideoId(url);
      if (!videoId) throw new Error(`Could not parse this YouTube link: ${url}`);
      const owner = await resolveVideoOwner(videoId);
      const channelId = owner?.channelId ?? null;
      const postedAt = parsePostedAt(owner?.publishedAt);
      if (!channelId) {
        // API not configured or video unreadable — hold for review instead of guessing.
        accept({ url, platform, handle: "", status: "pending_review", postedAt });
      } else if (!mine.some((a: any) => a.platform_user_id === channelId)) {
        // Manually-verified accounts have no platform_user_id — hold for admin
        // review instead of rejecting (admin verifies channel ownership manually).
        const manualAcct = mine.find((a: any) => a.platform === "youtube" && !a.platform_user_id);
        if (manualAcct) {
          accept({ url, platform, handle: (manualAcct as any).handle, status: "pending_review", postedAt });
        } else {
          throw new Error("This YouTube video is not from one of your verified channels.");
        }
      } else {
        const acct = mine.find((a: any) => a.platform_user_id === channelId);
        accept({ url, platform, handle: (acct as any).handle, status: "pending_review", postedAt }, true);
      }
    } else {
      // Instagram: resolve the reel's author via Apify and bind it to one of
      // the clipper's verified accounts. This is the authorship check — a
      // clipper can't earn on someone else's viral reel.
      let owner: string | null = null;
      let igStats: { views: number | null; likes: number | null; comments: number | null } | undefined;
      let postedAt: Date | null = null;
      try {
        const { fetchInstagramStats } = await import("./apify");
        // Bound the Apify call: the actor poll can run up to 4 minutes, but
        // this is a server action — a slow scrape must not hang the upload.
        // On timeout the clip falls through to manual review below.
        const stats = await Promise.race([
          fetchInstagramStats([url]),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("apify-timeout")), 25000)
          ),
        ]);
        const s = stats.get(url);
        postedAt = parsePostedAt(s?.postedAt);
        if (s?.ownerUsername) {
          owner = s.ownerUsername.toLowerCase();
          igStats = { views: s.views, likes: s.likes, comments: s.comments };
        }
      } catch {
        /* Apify failure falls through to manual review below */
      }
      if (!owner) {
        // Couldn't read the author (private/deleted post, Apify hiccup) —
        // hold for manual review rather than guessing.
        accept({ url, platform, handle: "", status: "pending_review", postedAt });
      } else if (!mine.some((a: any) => norm(a.handle) === owner)) {
        throw new Error(
          `This reel is from @${owner}, which is not one of your verified Instagram accounts. Connect and verify @${owner} first, or upload from a verified account.`
        );
      } else {
        accept({ url, platform, handle: `@${owner}`, status: "pending_review", postedAt, igStats }, true);
      }
    }
  }

  // Server clock, taken here so the stored time is when the rows are written.
  const submittedAt = new Date();
  const rows = prepared.map((p) => ({
    user_id: userId,
    campaign_id: campaignId,
    platform: p.platform,
    post_url: p.url,
    media_key: p.mediaKey,
    media_verified: p.verified,
    account_handle: p.handle,
    streamer_name: "",
    tracking_status: p.status,
    submitted_at: submittedAt.toISOString(),
    posted_at: p.postedAt?.toISOString() ?? null,
  }));
  // posted_at and submitted_at are server-verified, so only the service role
  // may write them (the clips insert policy rejects them from a user session).
  // Every check above has already run in this action.
  const { data: inserted, error } = await svc
    .from("clips")
    .insert(rows)
    .select("id, post_url, platform, account_handle");
  // 23505 = the one-clip-per-post index (migration 031). The insert is one
  // statement, so none of this batch was saved.
  if (error?.code === "23505") {
    throw new Error(
      "One of these posts has already been submitted. Each post can only be submitted once, so none of these links were added."
    );
  }
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard", "layout");
  const held = prepared.filter((p) => p.status === "pending_review").length;

  // Initial view snapshot at upload time: fetch stats for the new clips right
  // away so the clipper sees real numbers immediately instead of waiting for
  // the daily scan cron (which only covers tracking-status clips anyway).
  // Fire-and-forget like the admin email below — the daily cron backstops it.
  (async () => {
    try {
      const newClips = (inserted ?? []) as any[];
      const yt = newClips.filter((c) => c.platform === "youtube");
      const ig = newClips.filter((c) => c.platform === "instagram");
      const snapshots: { clip_id: string; views: number; likes: number; comments: number }[] = [];
      if (yt.length > 0) {
        const { fetchVideoStats } = await import("./youtube");
        const ids = yt
          .map((c) => ({ id: c.id as string, videoId: extractYouTubeVideoId(c.post_url as string) }))
          .filter((c) => c.videoId);
        const stats = await fetchVideoStats(ids.map((c) => c.videoId as string));
        for (const c of ids) {
          const s = stats.get(c.videoId as string);
          if (s) snapshots.push({ clip_id: c.id, views: s.views ?? 0, likes: s.likes ?? 0, comments: s.comments ?? 0 });
        }
      }
      if (ig.length > 0) {
        // Reuse the stats already fetched during the authorship check above —
        // no second Apify call. Clips held for review (no igStats) get their
        // first snapshot from the daily scan cron after approval.
        const byUrl = new Map(prepared.filter((p) => p.igStats).map((p) => [p.url, p.igStats!]));
        for (const c of ig) {
          const s = byUrl.get(c.post_url as string);
          if (s) snapshots.push({ clip_id: c.id as string, views: s.views ?? 0, likes: s.likes ?? 0, comments: s.comments ?? 0 });
        }
      }
      if (snapshots.length > 0) {
        // clip_metric_snapshots has no user INSERT policy (service-role writes
        // only, per migration 006) — the session client would be RLS-rejected.
        // The server action itself is the trust boundary, so use svc.
        const { error: snapError } = await svc.from("clip_metric_snapshots").insert(snapshots);
        if (snapError) throw snapError;
      }
    } catch {
      /* best-effort; the daily scan cron picks up anything missed */
    }
  })();

  // Email the admin one-click review links (fire-and-forget for the user).
  try {
    const [{ data: camp }, { data: prof }] = await Promise.all([
      supabase.from("campaigns").select("name").eq("id", campaignId).single(),
      supabase.from("profiles").select("display_name").eq("id", userId).single(),
    ]);
    const { notifyClipsSubmitted } = await import("./admin-email");
    await notifyClipsSubmitted(
      ((inserted ?? []) as any[]).map((c) => ({
        id: c.id as string,
        url: c.post_url as string,
        platform: String(c.platform),
        handle: (c.account_handle as string) || "",
        campaignName: (camp as any)?.name ?? "a campaign",
        clipperName: (prof as any)?.display_name ?? "A clipper",
      }))
    );
  } catch {
    /* admin email is best-effort; the clips are already saved */
  }

  return { inserted: rows.length, heldForReview: held };
}

export async function joinCampaign(campaignId: string) {
  // Eligibility-enforcing join lives in lib/eligibility.ts (single source of truth).
  const { joinCampaign: eligibleJoin } = await import("./eligibility");
  return eligibleJoin(campaignId);
}

async function addPaymentMethod__impl(type: PayoutMethod, identifier: string) {
  const { supabase, userId } = await authed();
  const id = identifier.trim();
  if (!id) throw new Error("Enter your payment identifier.");
  if (type === "upi" && !id.includes("@")) {
    throw new Error("Enter a valid UPI ID (e.g. name@upi).");
  }
  if (type === "paypal" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(id)) {
    throw new Error("Enter a valid PayPal email.");
  }
  // USDT/USDC on Ethereum: payouts go to this exact string, so reject typos
  // and wrong-chain addresses before money is sent to them.
  if ((type === "usdt_eth" || type === "usdc_eth") && !/^0x[0-9a-fA-F]{40}$/.test(id)) {
    throw new Error("Enter a valid Ethereum address (0x followed by 40 characters).");
  }
  if (id.length > 254) throw new Error("That payment identifier is too long.");
  const { data: existing } = await supabase.from("payment_methods").select("id").eq("user_id", userId);
  const { error } = await supabase.from("payment_methods").insert({
    user_id: userId, type, identifier: id, is_default: !existing || existing.length === 0,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/payments");
}

async function deletePaymentMethod__impl(id: string) {
  const { supabase, userId } = await authed();
  const { error } = await supabase.from("payment_methods").delete().eq("id", id).eq("user_id", userId);
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/payments");
}

async function setDefaultPaymentMethod__impl(id: string) {
  const { supabase, userId } = await authed();
  await supabase.from("payment_methods").update({ is_default: false }).eq("user_id", userId);
  const { error } = await supabase.from("payment_methods").update({ is_default: true }).eq("id", id).eq("user_id", userId);
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/payments");
}

type OwnAccount = { id: string; verified: boolean; verification_code: string };

/** The user's own row for this handle, if any. Case-insensitive: rows saved
 *  before handles were lowercased keep their casing ("@Buttiememes"). */
async function findOwnAccount(supabase: any, userId: string, platform: Platform, handle: string): Promise<OwnAccount | undefined> {
  const { data, error } = await supabase
    .from("social_accounts")
    .select("id, verified, verification_code")
    .eq("user_id", userId)
    .eq("platform", platform)
    .ilike("handle", ilikeExact(handle))
    .order("verified", { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  return (data ?? [])[0];
}

/** Email the admin one-click verify/reject links (best-effort). */
async function notifyAdminOfNewAccount(supabase: any, userId: string, acct: { id: string; platform: Platform; handle: string; code: string }) {
  try {
    const { data: prof } = await supabase.from("profiles").select("display_name").eq("id", userId).single();
    const { notifyAccountVerification } = await import("./admin-email");
    await notifyAccountVerification({
      id: acct.id,
      platform: String(acct.platform),
      handle: acct.handle,
      code: acct.code,
      clipperName: (prof as { display_name?: string } | null)?.display_name ?? "A clipper",
    });
  } catch {
    /* admin email is best-effort; the account is already saved */
  }
}

async function connectSocialAccount__impl(platform: Platform, handle: string) {
  const { supabase, userId } = await authed();
  const h = cleanHandle(platform, handle);
  const existing = await findOwnAccount(supabase, userId, platform, h);
  // Never un-verify an already-verified account: re-adding it is a no-op error.
  if (existing?.verified) throw new Error("This account is already connected and verified.");
  // Re-adding a pending account keeps its code: the clipper may already have
  // put it in their bio, and a new one would silently stop matching.
  if (existing) return { verificationCode: existing.verification_code };

  const code = makeVerificationCode();
  const { data: acct, error } = await supabase.from("social_accounts").insert({
    user_id: userId,
    platform,
    handle: h,
    verified: false,
    verification_code: code,
    // Starts the 3-minute gate for the automated bio check.
    verification_requested_at: new Date().toISOString(),
  }).select("id").single();
  if (isUniqueViolation(error)) {
    // A double click inserted it a moment ago: answer with that row's code.
    const raced = await findOwnAccount(supabase, userId, platform, h);
    if (raced) return { verificationCode: raced.verification_code };
  }
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/accounts");
  await notifyAdminOfNewAccount(supabase, userId, { id: (acct as { id: string }).id, platform, handle: h, code });
  return { verificationCode: code };
}

export type VerifyResult =
  | { ok: true }
  | { ok: false; reason: string; manual?: boolean; waiting?: boolean; waitSeconds?: number };

let warnedNoCooldownColumn = false;

/**
 * Server-side cooldown for the automated bio check: one per
 * BIO_CHECK_COOLDOWN_SECONDS per account. The claim is one atomic update, so
 * double clicks and parallel website/Discord presses run a single check.
 * Returns the reply to send when the check must not run now, else undefined.
 */
async function bioCheckBlocked(id: string, userId: string, code: string): Promise<VerifyResult | undefined> {
  const db = verificationDb();
  const cooldownMs = BIO_CHECK_COOLDOWN_SECONDS * 1000;
  const cutoff = new Date(Date.now() - cooldownMs).toISOString();
  const { data, error } = await db
    .from("social_accounts")
    .update({ bio_checked_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .or(`bio_checked_at.is.null,bio_checked_at.lt.${cutoff}`)
    .select("id");
  if (error) {
    // Only a missing column (migration 034 not run yet) lets the check run
    // without a cooldown; any other error must not open up paid checks.
    const missingColumn = error.code === "42703" || error.code === "PGRST204";
    if (!missingColumn) return { ok: false, reason: "Verification is busy right now. Please try again in a minute." };
    if (!warnedNoCooldownColumn) console.error("[verify] bio check cooldown off: run migration 034");
    warnedNoCooldownColumn = true;
    return undefined;
  }
  if ((data ?? []).length > 0) return undefined;
  const { data: row } = await db.from("social_accounts").select("bio_checked_at").eq("id", id).maybeSingle();
  const last = (row as { bio_checked_at: string | null } | null)?.bio_checked_at;
  const leftMs = last ? cooldownMs - (Date.now() - new Date(last).getTime()) : cooldownMs;
  const waitSeconds = Math.max(1, Math.ceil(leftMs / 1000));
  return { ok: false, waiting: true, waitSeconds, reason: `Checking again in ${waitSeconds}s. Keep ${code} in your bio.` };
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
  if (error) return { ok: false, reason: error.message };
  revalidatePath("/dashboard/accounts");
  return { ok: true };
}

type PendingAccount = { platform: Platform; handle: string; verification_code: string; verification_requested_at: string | null };

/**
 * Verify a social account with the bio-code bot.
 * YouTube is checked live via the YouTube Data API (bio must contain the code).
 * Instagram is checked via an Apify bio scrape once the code has been issued
 * for 3+ minutes (code must be in bio). TikTok / X have no automated
 * bio source, so those stay pending for manual review.
 */
async function verifySocialAccount__impl(id: string): Promise<VerifyResult> {
  const { supabase, userId } = await authed();
  const { data } = await supabase
    .from("social_accounts")
    .select("id, platform, handle, verification_code, verified, verification_requested_at")
    .eq("id", id)
    .eq("user_id", userId)
    .single();
  if (!data) return { ok: false, reason: "Account not found." };
  if (data.verified) return { ok: true };
  const acct = data as PendingAccount;

  // One account, one owner: whoever could edit the bio may have since lost it.
  // Checked before the paid bio check, so a taken handle costs nothing.
  if (await verifiedByAnotherUser(verificationDb(), acct.platform, acct.handle, userId)) {
    return { ok: false, manual: true, reason: alreadyOwnedMessage(acct.handle) };
  }
  if (acct.platform === "instagram") return verifyInstagramAccount(userId, id, acct);
  if (acct.platform !== "youtube") {
    return {
      ok: false,
      manual: true,
      reason:
        "Automated bio checks are only available for YouTube and Instagram right now — TikTok and X don't offer a way to read bios automatically. Add the code to your bio; accounts on these platforms are verified by manual review.",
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

/**
 * Instagram bio-code verification via Apify.
 * The check only runs once the code has been issued for BIO_CHECK_WAIT_MS —
 * the clipper needs time to actually add it to their bio — and then at most
 * once per cooldown, since each check is a paid Apify run.
 */
async function verifyInstagramAccount(userId: string, id: string, acct: PendingAccount): Promise<VerifyResult> {
  const requestedAt = acct.verification_requested_at
    ? new Date(acct.verification_requested_at).getTime()
    : 0;
  const elapsed = Date.now() - requestedAt;
  if (elapsed < BIO_CHECK_WAIT_MS) {
    const waitSeconds = Math.ceil((BIO_CHECK_WAIT_MS - elapsed) / 1000);
    return {
      ok: false,
      waiting: true,
      waitSeconds,
      reason: `The automatic bio check unlocks in about ${Math.max(1, Math.ceil(waitSeconds / 60))} minute(s). Make sure ${acct.verification_code} is in your Instagram bio.`,
    };
  }

  const blocked = await bioCheckBlocked(id, userId, acct.verification_code);
  if (blocked) return blocked;

  const { fetchInstagramProfile } = await import("./apify");
  const profile = await fetchInstagramProfile(acct.handle);
  if (!profile || profile.bio === null) {
    return {
      ok: false,
      reason:
        "Couldn't read the Instagram bio right now. Keep the code in your bio and try again in a minute — if it keeps failing, the account will be picked up by manual review.",
    };
  }
  if (!profile.bio.toLowerCase().includes(acct.verification_code.toLowerCase())) {
    return {
      ok: false,
      reason: `The code ${acct.verification_code} wasn't found in the Instagram bio for ${acct.handle}. Add it to your bio and try again.`,
    };
  }
  return markVerified(id, userId, acct.handle, {
    follower_count: profile.followers ?? 0,
    platform_user_id: profile.username ?? acct.handle,
  });
}

async function removeSocialAccount__impl(id: string) {
  const { supabase, userId } = await authed();
  const { error } = await supabase.from("social_accounts").delete().eq("id", id).eq("user_id", userId);
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/accounts");
}

async function updateProfile__impl(input: { displayName: string; bio: string; publicProfile: boolean }) {
  const { supabase, userId } = await authed();
  const { error } = await supabase.from("profiles").update({
    display_name: input.displayName.trim() || "Clipper",
    bio: input.bio.trim() || null,
    public_profile: input.publicProfile,
  }).eq("id", userId);
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard", "layout");
}

async function createTeam__impl(name: string) {
  const { supabase, userId } = await authed();
  const n = name.trim();
  if (!n) throw new Error("Enter a team name.");
  const code = Math.random().toString(36).slice(2, 10).toUpperCase();
  const { error } = await supabase.from("teams").insert({
    owner_id: userId, name: n, referral_code: code,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/teams");
  return { referralCode: code };
}

async function deleteClip__impl(id: string) {
  const { supabase, userId } = await authed();
  // Only clips that never earned anything can be deleted: awaiting review or
  // rejected. Deleting a tracking/tracked clip would orphan payout data.
  const { data: clip } = await supabase
    .from("clips")
    .select("id, tracking_status")
    .eq("id", id)
    .eq("user_id", userId)
    .single();
  if (!clip) throw new Error("Clip not found.");
  const status = (clip as any).tracking_status;
  if (status !== "pending_review" && status !== "not_tracking") {
    throw new Error("Only clips awaiting review or rejected can be deleted.");
  }
  const { error } = await supabase.from("clips").delete().eq("id", id).eq("user_id", userId);
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard", "layout");
}

/** Re-check whether the signed-in clipper is in the Wondeed Discord server. */
async function recheckDiscordMembership__impl() {
  const { userId } = await authed();
  const { refreshGuildMembership } = await import("./discord/link");
  const status = await refreshGuildMembership(userId);
  revalidatePath("/dashboard", "layout");
  return status;
}

export async function signOutAction() {
  const supabase = createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

/**
 * Permanently delete the caller's account and all associated data.
 * Uses the service role (admin) client — the profiles table has
 * ON DELETE CASCADE from auth.users, so profile/brands/campaigns/clips
 * rows are removed automatically.
 */
async function deleteAccountAction__impl() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { createServiceClient } = await import("./supabase/service");
  const svc = createServiceClient();
  if (!svc) throw new Error("Account deletion is temporarily unavailable.");

  const { error } = await svc.auth.admin.deleteUser(user.id);
  if (error) throw new Error(error.message);

  await supabase.auth.signOut();
  redirect("/");
}


// ── Client-facing wrappers ──────────────────────────────────
// Failures come back as data (see lib/action-result.ts) so the real
// message survives production builds. Callers: `await call(action(...))`.

export async function uploadClips(...args: Parameters<typeof uploadClips__impl>) {
  return attempt(() => uploadClips__impl(...args));
}

export async function addPaymentMethod(...args: Parameters<typeof addPaymentMethod__impl>) {
  return attempt(() => addPaymentMethod__impl(...args));
}

export async function deletePaymentMethod(...args: Parameters<typeof deletePaymentMethod__impl>) {
  return attempt(() => deletePaymentMethod__impl(...args));
}

export async function setDefaultPaymentMethod(...args: Parameters<typeof setDefaultPaymentMethod__impl>) {
  return attempt(() => setDefaultPaymentMethod__impl(...args));
}

export async function connectSocialAccount(...args: Parameters<typeof connectSocialAccount__impl>) {
  return attempt(() => connectSocialAccount__impl(...args));
}

export async function verifySocialAccount(...args: Parameters<typeof verifySocialAccount__impl>) {
  return attempt(() => verifySocialAccount__impl(...args));
}

export async function removeSocialAccount(...args: Parameters<typeof removeSocialAccount__impl>) {
  return attempt(() => removeSocialAccount__impl(...args));
}

export async function updateProfile(...args: Parameters<typeof updateProfile__impl>) {
  return attempt(() => updateProfile__impl(...args));
}

export async function createTeam(...args: Parameters<typeof createTeam__impl>) {
  return attempt(() => createTeam__impl(...args));
}

export async function deleteClip(...args: Parameters<typeof deleteClip__impl>) {
  return attempt(() => deleteClip__impl(...args));
}

export async function recheckDiscordMembership(...args: Parameters<typeof recheckDiscordMembership__impl>) {
  return attempt(() => recheckDiscordMembership__impl(...args));
}

export async function deleteAccountAction(...args: Parameters<typeof deleteAccountAction__impl>) {
  return attempt(() => deleteAccountAction__impl(...args));
}
