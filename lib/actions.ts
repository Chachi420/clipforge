"use server";


import { attempt } from "./action-result";
import { tracked } from "./flow-log";
import { detectPlatform } from "./clip-platform";
import { classifyFreshness, freshnessRejection, parsePostedAt } from "./clip-freshness";
import { mediaKey } from "./media-key";
import { ALREADY_SUBMITTED, CAMPAIGN_ENDED, oneLinkPerPost, refuseAlreadySubmitted, refuseOthersChannel, refuseOthersPage, sharedPostLookup } from "./clip-intake";
import { revalidatePath } from "next/cache";
import { waitUntil } from "@vercel/functions";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import { PAYOUT_METHOD_LABELS, type Platform, type PayoutMethod } from "./types";
import { cleanHandle, ilikeExact } from "./handle";
import { isUniqueViolation } from "./account-ownership";
import { verifyPendingAccount, type PendingAccount, type VerifyResult } from "./verification";
export type { VerifyResult } from "./verification";
import { extractYouTubeVideoId, resolveChannelHandle, resolveVideoOwner } from "./youtube";
import { brandSpend, campaignSpend } from "./brand-spend";
import { formatMoney } from "./format";
import { cleanPayoutAddress, inPayoutOrder, maskIdentifier } from "./payout-methods";
import { GET_REEL_FIRST, reelLinksProblem } from "./reel-submit";

async function authed() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new Error("Demo mode: connect Supabase to enable this action.");
  }
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, userId: user.id };
}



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


/** Submit clip URLs to a campaign. No verified account is needed: the page
 *  name is read from each post, and every clip waits in `pending_review`
 *  until an admin approves it. A post from one of the clipper's own verified
 *  accounts is marked media_verified; one from a page another clipper has
 *  verified is refused. Returns { inserted } or throws. */
async function uploadClips__impl(campaignId: string, urls: string[]) {
  const { supabase, userId } = await authed();
  const clean = oneLinkPerPost(urls.map((u) => u.trim()).filter(Boolean)).slice(0, 25);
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
    // "*" rather than a column list: visibility_min_followers (036) may not exist yet.
    .select("*")
    .eq("id", campaignId)
    .single();
  // PGRST116 = no such row. Anything else is a failed read, such as a rejected
  // bot token (SUPABASE_JWT_SECRET, lib/actor.ts): don't blame the campaign.
  if (campaignError && campaignError.code !== "PGRST116") {
    console.error("[upload] campaign read failed:", campaignId, campaignError.code, campaignError.message);
    throw new Error("We couldn't load this campaign right now. Please try again.");
  }
  if (!campaign) throw new Error("Campaign not found.");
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
  // Randomiser gate (050, #175): the clip must come from the reel this clipper
  // holds, as one Instagram and/or one YouTube link. Discord /submit sees the
  // same messages.
  let reelId: string | null = null;
  if ((campaign as any).randomiser_enabled) {
    const linkProblem = reelLinksProblem(clean.map((u) => detectPlatform(u)));
    if (linkProblem) throw new Error(linkProblem);
    const { data: hold, error: holdError } = await svc
      .from("reel_holds")
      .select("reel_id")
      .eq("campaign_id", (campaign as any).id)
      .eq("user_id", userId)
      .maybeSingle();
    if (holdError) {
      console.error("[upload] reel hold read failed:", (campaign as any).id, holdError.message);
      throw new Error("We couldn't check your reel. Please try again.");
    }
    if (!hold) throw new Error(GET_REEL_FIRST);
    reelId = (hold as any).reel_id as string;
  }
  // Budget gate: a campaign at its budget cap has ended. The daily check would
  // pause it later; this stops clips the moment the cap is reached. Real money
  // against the real cap (never the admin preview ratio).
  const budgetCap = Number((campaign as any).budget_cap ?? 0);
  if (budgetCap > 0) {
    let committed: number;
    try {
      committed = await campaignSpend(svc, (campaign as any).id);
    } catch {
      throw new Error("We couldn't check this campaign's budget. Please try again.");
    }
    if (committed >= budgetCap) {
      try {
        const { endCampaign } = await import("./campaign-limits");
        await endCampaign(svc, campaign as any, `spend (${formatMoney(committed)}) reached the budget cap (${formatMoney(budgetCap)})`);
      } catch (e) {
        console.error("[upload] could not end the campaign at its cap:", (campaign as any).id, e);
      }
      throw new Error(CAMPAIGN_ENDED);
    }
  }
  {
    const { data: topups } = await svc.from("brand_topups").select("amount").eq("brand_id", (campaign as any).brand_id);
    const funded = (topups ?? []).reduce((s: number, t: any) => s + Number(t.amount ?? 0), 0);
    // Spend (lib/brand-spend.ts).
    let spent: number;
    try {
      spent = await brandSpend(svc, (campaign as any).brand_id);
    } catch {
      throw new Error("We couldn't check this campaign's funds. Please try again.");
    }
    if (funded - spent <= 0) {
      throw new Error("This campaign's brand is out of funds — clips can't be accepted right now.");
    }
  }

  const { data: accounts } = await supabase
    .from("social_accounts")
    .select("platform, handle, platform_user_id")
    .eq("user_id", userId)
    .eq("verified", true);
  const verified = accounts ?? [];
  const byPlatform = (p: Platform) => verified.filter((a: any) => a.platform === p);

  type Prepared = { url: string; platform: Platform; mediaKey: string; verified: boolean; handle: string; status: string; postedAt: Date | null; stats?: { views: number | null; likes: number | null; comments: number | null } };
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
  // A follower minimum only means something on a page the clipper owns, so
  // these campaigns take clips from verified pages only. A post whose page
  // couldn't be read is still held for the admin.
  const followersOnly =
    (campaign as any).eligibility_type === "followers" || Number((campaign as any).visibility_min_followers ?? 0) > 0;
  const requireOwnPage = (own: boolean, handle: string) => {
    if (followersOnly && !own) {
      throw new Error(
        `This campaign has a follower minimum, so clips must come from a page you've verified. Verify ${handle} first, under Your accounts on the Clips page.`
      );
    }
  };
  const postLookup = sharedPostLookup(clean);
  await refuseAlreadySubmitted(svc, clean, userId);
  for (const url of clean) {
    assertValidClipUrl(url);
    const platform = detectPlatform(url)!;
    // X view tracking isn't built — reject before any platform handling.
    if (platform === "x") {
      throw new Error("X tracking isn't live yet — upload from YouTube, Instagram or TikTok instead.");
    }
    const mine = byPlatform(platform);
    if (platform === "youtube") {
      const videoId = extractYouTubeVideoId(url);
      if (!videoId) throw new Error(`Could not parse this YouTube link: ${url}`);
      const owner = await resolveVideoOwner(videoId);
      const channelId = owner?.channelId ?? null;
      const postedAt = parsePostedAt(owner?.publishedAt);
      const own = channelId ? mine.find((a: any) => a.platform_user_id === channelId) : undefined;
      if (own) {
        accept({ url, platform, handle: (own as any).handle, status: "pending_review", postedAt }, true);
        continue;
      }
      // Null when the API isn't configured or the video is unreadable: the
      // clip is held without a page name and the admin fills it in.
      if (channelId) await refuseOthersChannel(svc, channelId, userId);
      const handle = channelId ? await resolveChannelHandle(channelId) : null;
      // An account verified by hand has no channel id, so match it by handle.
      const ownByHandle = handle !== null && mine.some((a: any) => norm(a.handle) === norm(handle));
      if (handle && !ownByHandle) await refuseOthersPage(svc, platform, handle, userId);
      if (handle) requireOwnPage(ownByHandle, handle);
      accept({ url, platform, handle: handle ?? "", status: "pending_review", postedAt }, ownByHandle);
    } else {
      // Instagram / TikTok: read the post's author and first stats via Apify.
      const s = (await postLookup(platform)).get(url);
      const postedAt = parsePostedAt(s?.postedAt);
      const owner = s?.ownerUsername?.toLowerCase() ?? null;
      if (!owner) {
        // Couldn't read the author (private/deleted post, Apify failure —
        // logged in lib/apify.ts): the admin fills in the page name.
        accept({ url, platform, handle: "", status: "pending_review", postedAt });
      } else {
        const own = mine.some((a: any) => norm(a.handle) === owner);
        if (!own) await refuseOthersPage(svc, platform, `@${owner}`, userId);
        requireOwnPage(own, `@${owner}`);
        const stats = { views: s!.views, likes: s!.likes, comments: s!.comments };
        accept({ url, platform, handle: `@${owner}`, status: "pending_review", postedAt, stats }, own);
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
    ...(reelId ? { reel_id: reelId } : {}),
  }));
  // Randomiser: release the hold in the same statement that proves we still
  // have it, so two submits at once (double tap, website + Discord) can't both
  // tie links to one reel. The loser gets GET_REEL_FIRST.
  if (reelId) {
    const { data: released, error: releaseError } = await svc
      .from("reel_holds")
      .delete()
      .eq("campaign_id", (campaign as any).id)
      .eq("user_id", userId)
      .eq("reel_id", reelId)
      .select("reel_id");
    if (releaseError) {
      console.error("[upload] reel hold release failed:", (campaign as any).id, userId, releaseError.message);
      throw new Error("We couldn't check your reel. Please try again.");
    }
    if (!released?.length) throw new Error(GET_REEL_FIRST);
  }
  // posted_at and submitted_at are server-verified, so only the service role
  // may write them (the clips insert policy rejects them from a user session).
  // Every check above has already run in this action.
  const { data: inserted, error } = await svc
    .from("clips")
    .insert(rows)
    .select("id, post_url, platform, account_handle, media_verified");
  if (error && reelId) {
    // Nothing was saved: give the clipper their reel back. If someone else
    // claimed it in the meantime this conflicts and they press Get a reel.
    const { error: restoreError } = await svc
      .from("reel_holds")
      .insert({ campaign_id: (campaign as any).id, user_id: userId, reel_id: reelId });
    if (restoreError) console.error("[upload] reel hold restore failed:", (campaign as any).id, userId, restoreError.message);
  }
  // 23505 = the one-clip-per-post index (migration 031). The insert is one
  // statement, so none of this batch was saved.
  if (error?.code === "23505") {
    throw new Error(ALREADY_SUBMITTED);
  }
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard", "layout");
  const held = prepared.filter((p) => p.status === "pending_review").length;

  // Initial view snapshot at upload time: fetch stats for the new clips right
  // away so the clipper sees real numbers immediately instead of waiting for
  // the daily scan cron (which only covers tracking-status clips anyway).
  // Runs after the reply under waitUntil, so Vercel doesn't freeze it
  // half-way; the daily cron backstops anything missed.
  const snapshot = (async () => {
    try {
      const newClips = (inserted ?? []) as any[];
      const yt = newClips.filter((c) => c.platform === "youtube");
      const scraped = newClips.filter((c) => c.platform === "instagram" || c.platform === "tiktok");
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
      if (scraped.length > 0) {
        // Reuse the stats already fetched during the authorship check above —
        // no second Apify call. Clips held for review (no stats) get their
        // first snapshot from the daily scan cron after approval.
        const byUrl = new Map(prepared.filter((p) => p.stats).map((p) => [p.url, p.stats!]));
        for (const c of scraped) {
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
    } catch (e) {
      // Best-effort; the daily scan cron picks up anything missed.
      console.error("[upload] first view snapshot failed:", e instanceof Error ? e.message : JSON.stringify(e));
    }
  })();
  try {
    waitUntil(snapshot);
  } catch {
    /* not on Vercel: the promise still runs */
  }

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
        ownerVerified: c.media_verified === true,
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

/** Log what the database said, show the clipper a plain sentence. */
function methodsFailed(doing: string, userId: string, error: { message: string }, shown: string): Error {
  console.error(`[payout-methods] ${doing} failed:`, userId, error.message);
  return new Error(shown);
}

/** Where the money goes has changed. Tell the owner on Wondeed and in Discord,
 *  in case it wasn't them. The change is saved, so this never fails it. */
async function tellOwner(userId: string, type: PayoutMethod, address: string): Promise<void> {
  try {
    const { insertNotificationInternal } = await import("./admin-internal");
    await insertNotificationInternal(
      userId,
      "payout_method",
      "Your payout method changed",
      `Payouts now go to ${PAYOUT_METHOD_LABELS[type]}, ${maskIdentifier(address)}. If this wasn't you, contact support right away.`
    );
  } catch (e) {
    console.error("[payout-methods] owner notice failed:", userId, e);
  }
}

/** Saves a payout method. Only a first one starts receiving money; adding
 *  another never changes where payouts go. */
async function addPaymentMethod__impl(type: PayoutMethod, identifier: string): Promise<{ id: string }> {
  const { supabase, userId } = await authed();
  const address = cleanPayoutAddress(type, identifier);
  const notSaved = "We couldn't save your payout method. Please try again.";
  const { data: saved, error: readError } = await inPayoutOrder(
    supabase.from("payment_methods").select("id, is_default").eq("user_id", userId)
  ).limit(1);
  if (readError) throw methodsFailed("read", userId, readError, notSaved);
  // With no default, the newest method gets the money, so a new one would take
  // over. Mark the current one first.
  const current = saved?.[0];
  if (current && !current.is_default) {
    const { error } = await supabase.from("payment_methods").update({ is_default: true }).eq("id", current.id).eq("user_id", userId);
    if (error) throw methodsFailed("keep current", userId, error, notSaved);
  }
  const { data: added, error } = await supabase
    .from("payment_methods")
    .insert({ user_id: userId, type, identifier: address, is_default: !current })
    .select("id")
    .single();
  if (isUniqueViolation(error)) throw new Error("You already saved this payout method.");
  if (error) throw methodsFailed("add", userId, error, notSaved);
  if (!current) await tellOwner(userId, type, address);
  revalidatePath("/dashboard", "layout");
  return { id: added.id };
}

async function deletePaymentMethod__impl(id: string) {
  const { supabase, userId } = await authed();
  const { error } = await supabase.from("payment_methods").delete().eq("id", id).eq("user_id", userId);
  if (error) throw methodsFailed("remove", userId, error, "We couldn't remove this payout method. Please try again.");
  revalidatePath("/dashboard", "layout");
}

/** One statement in the database (migration 039), so no moment has two defaults or none. */
async function setDefaultPaymentMethod__impl(id: string) {
  const { supabase, userId } = await authed();
  const { data, error } = await supabase.rpc("set_default_payout_method", { p_method: id });
  if (error) throw methodsFailed("set default", userId, error, "We couldn't switch your payout method. Please try again.");
  const chosen = data?.[0];
  if (!chosen) throw new Error("This payout method is no longer saved. Refresh the page.");
  await tellOwner(userId, chosen.type, chosen.identifier);
  revalidatePath("/dashboard", "layout");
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

  // Since migration 047 the database replaces the code and the request time
  // on insert; the values sent here only matter before 047 has run.
  const insert = () => supabase.from("social_accounts").insert({
    user_id: userId,
    platform,
    handle: h,
    verified: false,
    verification_code: makeVerificationCode(),
    // Starts the 3-minute gate for the automated bio check.
    verification_requested_at: new Date().toISOString(),
  }).select("id, verification_code").single();
  let { data: acct, error } = await insert();
  if (isUniqueViolation(error)) {
    // A double click inserted it a moment ago: answer with that row's code.
    const raced = await findOwnAccount(supabase, userId, platform, h);
    if (raced) return { verificationCode: raced.verification_code };
    // Otherwise the new code was already taken (1 in ~887M): pick another.
    ({ data: acct, error } = await insert());
  }
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/accounts");
  const saved = acct as { id: string; verification_code: string };
  await notifyAdminOfNewAccount(supabase, userId, { id: saved.id, platform, handle: h, code: saved.verification_code });
  return { verificationCode: saved.verification_code };
}

/** Verify a social account with the bio-code bot (lib/verification.ts). */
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
  return verifyPendingAccount(userId, id, data as PendingAccount);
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
    .select("id, tracking_status, payout, paid_views")
    .eq("id", id)
    .eq("user_id", userId)
    .single();
  if (!clip) throw new Error("Clip not found.");
  const status = (clip as any).tracking_status;
  if (status !== "pending_review" && status !== "not_tracking") {
    throw new Error("Only clips awaiting review or rejected can be deleted.");
  }
  if (Number((clip as any).payout ?? 0) > 0 || Number((clip as any).paid_views ?? 0) > 0) {
    throw new Error("This clip is part of a payout, so it can't be deleted.");
  }
  // The delete policy (migration 040) has the same rules and the last word: a
  // row it keeps back is not an error, so check that one was removed.
  const { data: removed, error } = await supabase.from("clips").delete().eq("id", id).eq("user_id", userId).select("id");
  if (error) throw new Error(error.message);
  if (!removed?.length) throw new Error("This clip can't be deleted any more. Refresh the page.");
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
  return tracked("upload", () => attempt(() => uploadClips__impl(...args)));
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
  return tracked("connect_account", () => attempt(() => connectSocialAccount__impl(...args)));
}

export async function verifySocialAccount(...args: Parameters<typeof verifySocialAccount__impl>) {
  return tracked("verify_account", () => attempt(() => verifySocialAccount__impl(...args)), (r) =>
    r.ok ? null : r.waiting ? undefined : r.reason
  );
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
