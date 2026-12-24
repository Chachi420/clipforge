// Data-access layer. Uses Supabase when configured, otherwise the demo
// dataset in lib/mock.ts. Every function returns the same shape either way,
// so pages never care which backend is active.
import { cache } from "react";
import { parseResourceLinks } from "./resource-links";
import { withBudgetProgress } from "./budget-progress";
import { forViewer } from "./budget-display";
import { getSessionUser } from "./auth";
import { isAdminUser } from "./admin";
import { capForViewer } from "./view-cap";
import { payoutMethodsOf } from "./campaign-payout-methods";
import { inPayoutOrder } from "./payout-methods";
import { withApprovedPages } from "./approved-accounts";
import { isHiddenFrom, readBestFollowers } from "./campaign-visibility";
import * as mock from "./mock";
import { APPROVED_STATUSES } from "./clip-status";
import type {
  AuthProvider, Bounty, Campaign, Clip, ClipperProfile, EligibilityType, Payout,
  SavedPayoutMethod, SocialAccount, Team,
} from "./types";

const useSupabase = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

export function isLive() {
  return useSupabase;
}

export function toCampaign(row: any, joinedIds?: Set<string>): Campaign {
  const isJoined = joinedIds ? joinedIds.has(row.id) : (row.is_joined ?? false);
  return {
    id: row.id, slug: row.slug, name: row.name, iconUrl: row.icon_url ?? "",
    coverUrl: row.cover_url ?? null,
    status: row.status, type: row.type, category: row.category,
    platforms: row.platforms, payoutMethods: payoutMethodsOf(row),
    ratePer100k: Number(row.rate_per_100k),
    platformRates: row.platform_rates ?? undefined,
    minViewsPerPost: row.min_views_per_post, minViewsTotal: row.min_views_total,
    // Clippers see the cap only after joining: it never reaches the browser for other campaigns.
    maxPaidViewsPerClip: capForViewer(row.max_paid_views_per_clip, isJoined),
    daysLeft: row.days_left, startDate: row.start_date,
    showBudgetProgress: row.show_budget_progress ?? false,
    budgetRatio: row.budget_display_ratio ?? null,
    budgetCap: row.budget_cap ?? undefined, durationMode: row.duration_mode,
    payoutMode: row.payout_mode, potValue: row.pot_value ?? undefined,
    bountyPot: row.bounty_pot ?? undefined, accountLimit: row.account_limit ?? undefined,
    rules: row.rules, isJoined,
    brandId: row.brand_id ?? undefined,
    eligibilityType: (row.eligibility_type as EligibilityType) ?? "open",
    minFollowers: row.min_followers ?? undefined,
    minAvgViews: row.min_avg_views ?? undefined,
    visibilityMinFollowers: row.visibility_min_followers ?? null,
    randomiserEnabled: Boolean(row.randomiser_enabled),
    promoFormats: row.promo_formats ?? ["video"],
    aspectRatios: row.aspect_ratios ?? ["9:16"],
    minDurationSec: row.min_duration_sec ?? null,
    maxDurationSec: row.max_duration_sec ?? null,
    requiredHashtags: row.required_hashtags ?? [],
    requiredTags: row.required_tags ?? [],
    sourceMaterialUrl: row.source_material_url ?? null,
    resourceLinks: parseResourceLinks(row.resource_links),
    minClipsExpected: row.min_clips_expected ?? 1,
    requiresPreapproval: row.requires_preapproval ?? false,
  };
}

export function toBounty(row: any): Bounty {
  return {
    id: row.id, campaignId: row.campaign_id, name: row.name,
    ratePer100k: Number(row.rate_per_100k), requirements: row.requirements,
    isActive: row.is_active, clipCount: row.clip_count ?? 0,
    totalViews: row.total_views ?? 0, budgetCap: row.budget_cap ?? undefined,
    budgetUsedPct: Number(row.budget_used_pct ?? 0),
  };
}

function latestMetrics(row: any) {
  const s = Array.isArray(row.clip_metric_snapshots)
    ? row.clip_metric_snapshots[0]
    : row.clip_metric_snapshots;
  return { views: s?.views ?? 0, likes: s?.likes ?? 0, comments: s?.comments ?? 0 };
}

function toClip(row: any): Clip {
  const { views, likes, comments } = "clip_metric_snapshots" in row
    ? latestMetrics(row)
    : { views: row.views ?? 0, likes: row.likes ?? 0, comments: row.comments ?? 0 };
  return {
    id: row.id, campaignId: row.campaign_id, bountyId: row.bounty_id,
    platform: row.platform, postUrl: row.post_url, accountHandle: row.account_handle,
    streamerName: row.streamer_name, trackingStatus: row.tracking_status,
    views, likes, comments,
    engagementPct: views ? Math.round(((likes + comments) / views) * 1000) / 10 : 0,
    payout: Number(row.payout ?? 0), submittedAt: row.submitted_at,
  };
}

function toProfile(row: any): ClipperProfile {
  return {
    id: row.id,
    provider: (row.provider ?? "google") as AuthProvider,
    email: row.email ?? "",
    displayName: row.display_name ?? "Clipper",
    bio: row.bio ?? null,
    avatarUrl: row.avatar_url ?? "",
    status: row.status ?? "active",
    role: row.role ?? "clipper",
    joinedAt: (row.joined_at ?? "").slice(0, 10),
    publicProfile: !!row.public_profile,
    discordId: row.discord_id ?? null,
    discordUsername: row.discord_username ?? null,
    discordInGuild: !!row.discord_in_guild,
    clipsApproved: 0, avgClipsPerDay: 0, activeDays: 0,
  };
}

async function sb() {
  const { createClient } = await import("./supabase/server");
  return createClient();
}

// ---------- campaigns ----------

/** Budget bars for the campaigns that show one. Payout totals need the service role. */
const addBudgetProgress = (campaigns: Campaign[]) =>
  withBudgetProgress(async () => (await import("./supabase/service")).createServiceClient(), campaigns);

/** Last step of every campaign read: the budget bars, then the viewer gate that decides who sees the ratio preview. */
async function finishCampaigns(campaigns: Campaign[], isAdmin: boolean): Promise<Campaign[]> {
  return (await addBudgetProgress(campaigns)).map((c) => forViewer(c, isAdmin));
}

const viewerIsAdmin = async (): Promise<boolean> => isAdminUser(await getSessionUser());

/** Campaigns this clipper may see, newest first. `complete` is false when part
 *  of the read failed, so the list or its "joined" marks can't be trusted. */
async function loadCampaigns(userId?: string): Promise<{ campaigns: Campaign[]; complete: boolean }> {
  if (!useSupabase) return { campaigns: mock.campaigns, complete: true };
  const supabase = await sb();
  // Pending (unapproved) briefs must not appear in the public explorer.
  const [{ data, error }, members] = await Promise.all([
    supabase.from("campaigns").select("*").neq("status", "pending").order("created_at", { ascending: false }),
    userId ? supabase.from("campaign_members").select("campaign_id").eq("user_id", userId) : null,
  ]);
  if (error) console.error("[db] getCampaigns failed:", error.message);
  if (members?.error) console.error("[db] joined campaigns failed:", userId, members.error.message);
  const complete = !error && !members?.error;
  const joined = members ? new Set<string>((members.data ?? []).map((r: any) => r.campaign_id)) : undefined;
  const isAdmin = await viewerIsAdmin();
  const campaigns = (data ?? []).map((r) => toCampaign(r, joined));
  // Skip the follower read unless some campaign this clipper hasn't joined uses the rule.
  if (!userId || !campaigns.some((c) => c.visibilityMinFollowers && !c.isJoined)) return { campaigns: await finishCampaigns(campaigns, isAdmin), complete };
  const best = await readBestFollowers(supabase, userId);
  return {
    campaigns: await finishCampaigns(
      campaigns.filter((c) => !isHiddenFrom(c.visibilityMinFollowers, best ?? 0, Boolean(c.isJoined))),
      isAdmin
    ),
    complete: complete && best !== null,
  };
}

/** Null when the campaigns, or which ones this clipper joined, couldn't be read. */
export async function readCampaigns(userId?: string): Promise<Campaign[] | null> {
  const { campaigns, complete } = await loadCampaigns(userId);
  return complete ? campaigns : null;
}

/** Whatever could be read, even after a failure. */
export async function getCampaigns(userId?: string): Promise<Campaign[]> {
  return (await loadCampaigns(userId)).campaigns;
}

/**
 * Every public (non-pending) campaign, for the logged-out marketing pages.
 * Cookie-less anon client (RLS already hides pending briefs) so those pages
 * stay static and ISR-cacheable; getCampaigns() reads cookies and would make
 * them dynamic.
 */
export async function getPublicCampaigns(): Promise<Campaign[]> {
  if (!useSupabase) return mock.campaigns.filter((c) => c.status !== "pending");
  const { createClient } = await import("@supabase/supabase-js");
  const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await anon.from("campaigns").select("*").neq("status", "pending").order("created_at", { ascending: false })
    // ponytail: newest 100 only; paginate /campaigns' past list if it ever outgrows that.
    .limit(100);
  // Throw rather than return []: ISR then keeps serving the last good page
  // instead of caching "no live campaigns" for the next 5 minutes.
  if (error) throw new Error(`[db] getPublicCampaigns failed: ${error.message}`);
  // Cookie-less (static pages): nobody is an admin here.
  return finishCampaigns((data ?? []).map((r) => toCampaign(r)), false);
}

/** One campaign, null when there is none a clipper may see. Throws when it, or
 *  whether they joined or may see it, couldn't be read: "not found" or "not joined" would be
 *  a wrong answer, so the error page with Try again shows instead. */
export async function getCampaign(slug: string, userId?: string, includePending = false): Promise<Campaign | null> {
  if (!useSupabase)
    return mock.campaigns.find((c) => c.slug === slug && (includePending || c.status !== "pending")) ?? null;
  const supabase = await sb();
  let q = supabase.from("campaigns").select("*").eq("slug", slug);
  // Pending (unapproved) briefs must not be reachable by direct slug either,
  // unless the caller explicitly opts in (brand/admin preview flows).
  if (!includePending) q = q.neq("status", "pending");
  const [{ data, error }, members] = await Promise.all([
    q.single(),
    userId ? supabase.from("campaign_members").select("campaign_id").eq("user_id", userId) : null,
  ]);
  // PGRST116 = no such row.
  if (error?.code === "PGRST116") return null;
  const failed = error ?? members?.error;
  if (failed) throw new Error(`[db] getCampaign failed: ${slug}: ${failed.message}`);
  const joined = members ? new Set<string>((members.data ?? []).map((r: any) => r.campaign_id)) : undefined;
  const campaign = toCampaign(data, joined);
  // Brand/admin previews (includePending) see everything; clippers get the follower rule.
  if (userId && !includePending && campaign.visibilityMinFollowers && !campaign.isJoined) {
    const followers = await readBestFollowers(supabase, userId);
    if (followers === null) throw new Error(`[db] getCampaign failed: ${slug}: follower count`);
    if (isHiddenFrom(campaign.visibilityMinFollowers, followers, false)) return null;
  }
  return (await finishCampaigns([campaign], await viewerIsAdmin()))[0];
}

/** A campaign's bounties; null when the read failed. */
export async function readBounties(campaignId: string): Promise<Bounty[] | null> {
  if (!useSupabase) return mock.bounties.filter((b) => b.campaignId === campaignId);
  const supabase = await sb();
  const { data, error } = await supabase.from("bounties").select("*").eq("campaign_id", campaignId);
  if (error) {
    console.error("[db] readBounties failed:", campaignId, error.message);
    return null;
  }
  return (data ?? []).map(toBounty);
}

/** Same, with a failed read shown as no bounties. */
export async function getBounties(campaignId: string): Promise<Bounty[]> {
  return (await readBounties(campaignId)) ?? [];
}

// ---------- clip activity (real data, last 52 weeks) ----------

const ACTIVITY_DAYS = 364; // 52 weeks

export interface ClipActivity {
  /** counts[0] = 363 days ago … counts[363] = today */
  counts: number[];
  activeDays: number;
  avgClipsPerDay: number;
}

export const getClipActivity = cache(async (userId: string): Promise<ClipActivity> => {
  let submittedAt: (string | null | undefined)[];
  if (!useSupabase) {
    submittedAt = mock.clips.map((c) => c.submittedAt);
  } else {
    const supabase = await sb();
    const { data, error } = await supabase
      .from("clips")
      .select("submitted_at")
      .eq("user_id", userId)
      .in("tracking_status", APPROVED_STATUSES);
    if (error) console.error("[db] getClipActivity failed:", userId, error.message);
    submittedAt = (data ?? []).map((r: any) => r.submitted_at);
  }
  const today = new Date();
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - (ACTIVITY_DAYS - 1));
  const startKey = start.toISOString().slice(0, 10);
  const counts = Array(ACTIVITY_DAYS).fill(0);
  const active = new Set<string>();
  for (const iso of submittedAt) {
    if (!iso) continue;
    const k = String(iso).slice(0, 10);
    if (k < startKey) continue;
    const idx = Math.round(
      (new Date(k + "T00:00:00Z").getTime() - start.getTime()) / 86400000
    );
    if (idx >= 0 && idx < ACTIVITY_DAYS) {
      counts[idx]++;
      active.add(k);
    }
  }
  const activeDays = active.size;
  const total = counts.reduce((a, b) => a + b, 0);
  const avgClipsPerDay = activeDays ? Math.round((total / activeDays) * 10) / 10 : 0;
  return { counts, activeDays, avgClipsPerDay };
});

// ---------- profile ----------

/** The profile row alone (its clip numbers are 0). Cached per request: the
 *  dashboard layout and the home page both need it. */
export const getProfileRow = cache(async (userId: string): Promise<ClipperProfile | null> => {
  if (!useSupabase) return mock.profile;
  const supabase = await sb();
  const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).single();
  if (error) console.error("[db] getProfile failed:", userId, error.message);
  return data && toProfile(data);
});

/** The profile with its clip numbers, which read every clip: Settings and Discord only. */
export const getProfile = cache(async (userId: string): Promise<ClipperProfile | null> => {
  if (!useSupabase) return mock.profile;
  const supabase = await sb();
  // Three independent reads: run them together, not one after another.
  const [profile, { count, error: countError }, activity] = await Promise.all([
    getProfileRow(userId),
    supabase.from("clips").select("id", { count: "exact", head: true }).eq("user_id", userId).in("tracking_status", APPROVED_STATUSES),
    getClipActivity(userId),
  ]);
  if (!profile) return null;
  if (countError) console.error("[db] getProfile clip count failed:", userId, countError.message);
  return {
    ...profile,
    clipsApproved: count ?? 0,
    activeDays: activity.activeDays,
    avgClipsPerDay: activity.avgClipsPerDay,
  };
});

// ---------- clips ----------

const CLIP_SELECT = `
  id, campaign_id, bounty_id, platform, post_url, account_handle,
  streamer_name, tracking_status, submitted_at,
  clip_metric_snapshots (views, likes, comments)
`;

/** A clipper's clips, newest first; null when the read failed. */
export async function readUserClips(
  userId: string,
  { campaignId, limit }: { campaignId?: string; limit?: number } = {}
): Promise<Clip[] | null> {
  if (!useSupabase) return mock.clips.filter((c) => !campaignId || c.campaignId === campaignId).slice(0, limit);
  const supabase = await sb();
  // payout stays out of CLIP_SELECT: public profiles read that too.
  let q = supabase.from("clips").select(`${CLIP_SELECT}, review_note, payout`).eq("user_id", userId)
    // Embedded to-many selects have no guaranteed order: pin the latest
    // snapshot explicitly so latestMetrics() reads [0] correctly.
    .order("scanned_at", { ascending: false, referencedTable: "clip_metric_snapshots" })
    .limit(1, { referencedTable: "clip_metric_snapshots" })
    .order("submitted_at", { ascending: false });
  if (campaignId) q = q.eq("campaign_id", campaignId);
  if (limit) q = q.limit(limit);
  const { data, error } = await q;
  if (error) {
    console.error("[db] readUserClips failed:", userId, error.message);
    return null;
  }
  return (data ?? []).map((r: any) => ({ ...toClip(r), reviewNote: r.review_note ?? null }));
}

/** Same, with a failed read shown as no clips. */
export async function getUserClips(userId: string, campaignId?: string): Promise<Clip[]> {
  return (await readUserClips(userId, { campaignId })) ?? [];
}

/** How many of a clipper's clips are flagged; 0 when the read failed. */
export async function countFlaggedClips(userId: string): Promise<number> {
  if (!useSupabase) return mock.clips.filter((c) => c.trackingStatus === "flagged").length;
  const { count, error } = await (await sb())
    .from("clips")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("tracking_status", "flagged");
  if (error) console.error("[db] countFlaggedClips failed:", userId, error.message);
  return count ?? 0;
}

// ---------- public profiles ----------

export async function getPublicProfile(userId: string): Promise<ClipperProfile | null> {
  if (!useSupabase) {
    const p = mock.profile;
    return p.publicProfile ? p : null;
  }
  const supabase = await sb();
  // PII-safe: read through the public_profiles view (id, display_name,
  // avatar_url only — emails can never leak through this path). The view
  // contains only opted-in public profiles, so a miss means 404.
  const { data, error } = await supabase
    .from("public_profiles")
    .select("id, display_name, avatar_url")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    console.error("[db] getPublicProfile failed:", userId, error.message);
    return null;
  }
  if (!data) return null;
  const row = data as any;
  return {
    id: row.id,
    provider: "google",
    email: "",
    displayName: row.display_name ?? "Clipper",
    bio: null,
    avatarUrl: row.avatar_url ?? "",
    status: "active",
    role: "clipper",
    joinedAt: "",
    publicProfile: true,
    clipsApproved: 0,
    avgClipsPerDay: 0,
    activeDays: 0,
  };
}

export async function getPublicClips(userId: string): Promise<Clip[]> {
  // Public profiles must show clips to visitors (RLS "own clips" blocks this),
  // so use the service role. Only clips an admin approved (now `tracking`) are public.
  if (!useSupabase) return mock.clips.filter((c: any) => c.userId === userId);
  const { createServiceClient } = await import("./supabase/service");
  const svc = createServiceClient();
  if (!svc) return [];
  const { data, error } = await svc
    .from("clips")
    .select(CLIP_SELECT)
    .eq("user_id", userId)
    .eq("tracking_status", "tracking")
    // Embedded to-many selects have no guaranteed order: pin the latest
    // snapshot so latestMetrics() reads [0] and only one row ships per clip.
    .order("scanned_at", { ascending: false, referencedTable: "clip_metric_snapshots" })
    .limit(1, { referencedTable: "clip_metric_snapshots" })
    .order("submitted_at", { ascending: false })
    .limit(50);
  if (error) {
    console.error("[db] getPublicClips failed:", userId, error.message);
    return [];
  }
  return (data ?? []).map(toClip);
}

// ---------- payouts ----------

/** A clipper's payouts, newest first; null when the read failed. */
export async function readUserPayouts(userId: string, campaignId?: string): Promise<Payout[] | null> {
  if (!useSupabase) return mock.payouts.filter((p) => !campaignId || p.campaignId === campaignId);
  const supabase = await sb();
  // ponytail: one row per campaign per request, so the API's 1,000-row limit is
  // years of requests away; page through it if a clipper ever gets there.
  let query = supabase
    .from("payouts")
    .select(
      "id, status, created_at, estimated_amount, total_views, total_clips, method, address, payout_cycles!inner(campaigns!inner(id, name))"
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .order("estimated_amount", { ascending: false });
  if (campaignId) query = query.eq("payout_cycles.campaign_id", campaignId);
  const { data, error } = await query;
  if (error) {
    console.error("[db] readUserPayouts failed:", userId, error.message);
    return null;
  }
  return (data ?? []).map((r: any) => ({
    id: r.id,
    campaignId: r.payout_cycles.campaigns.id,
    campaignName: r.payout_cycles.campaigns.name,
    status: r.status === "paid" ? "paid" : "pending",
    requestedAt: r.created_at,
    amount: Number(r.estimated_amount ?? 0),
    views: Number(r.total_views ?? 0),
    clips: Number(r.total_clips ?? 0),
    method: r.method ?? null,
    address: r.address ?? null,
  }));
}

/** When the clipper's latest payout request was turned down; null when none
 *  was, or it couldn't be read (they also got a notification). */
export async function readLastRefusal(userId: string): Promise<string | null> {
  if (!useSupabase) return null;
  const supabase = await sb();
  const { data, error } = await supabase
    .from("notifications")
    .select("created_at")
    .eq("user_id", userId)
    .eq("type", "payout_rejected")
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) console.error("[db] readLastRefusal failed:", userId, error.message);
  return data?.[0]?.created_at ?? null;
}

/** Saved payout methods, the one that gets the money first; null when the read
 *  failed. Read once per request: the menu, the payout box and the page share it. */
export const readPayoutMethods = cache(async (userId: string): Promise<SavedPayoutMethod[] | null> => {
  if (!useSupabase) return mock.savedPayoutMethods;
  const supabase = await sb();
  const { data, error } = await inPayoutOrder(
    supabase.from("payment_methods").select("id, type, identifier").eq("user_id", userId)
  );
  if (error) {
    console.error("[db] readPayoutMethods failed:", userId, error.message);
    return null;
  }
  return (data ?? []).map((r: any) => ({ id: r.id, type: r.type, address: r.identifier }));
});

// ---------- social accounts ----------

/** The clipper's connected accounts plus pages approved from their clips. `complete` is
 *  false when part of the read failed. */
async function loadSocialAccounts(userId: string): Promise<{ accounts: SocialAccount[]; complete: boolean }> {
  if (!useSupabase) {
    const clips = mock.clips.filter((c) => c.trackingStatus === "tracking");
    return { accounts: withApprovedPages(mock.socialAccounts, clips), complete: true };
  }
  const supabase = await sb();
  const [{ data, error }, { data: approved, error: approvedError }] = await Promise.all([
    supabase.from("social_accounts").select("*").eq("user_id", userId).order("connected_at"),
    // ponytail: reads the newest 1,000 approved clips (the API's row limit);
    // use a distinct-pages SQL function if a clipper ever outgrows that.
    supabase
      .from("clips")
      .select("platform, account_handle")
      .eq("user_id", userId)
      .eq("tracking_status", "tracking")
      .order("submitted_at", { ascending: false })
      .limit(1000),
  ]);
  if (error) console.error("[db] getUserSocialAccounts failed:", userId, error.message);
  if (approvedError) console.error("[db] approved pages failed:", userId, approvedError.message);
  const accounts = (data ?? []).map((r: any) => ({
    id: r.id, platform: r.platform, handle: r.handle, verified: r.verified,
    verificationCode: r.verification_code ?? "",
    followerCount: r.follower_count ?? 0,
    verifiedAt: r.verified_at,
  }));
  const pages = (approved ?? []).map((r: any) => ({ platform: r.platform, accountHandle: r.account_handle ?? "" }));
  return { accounts: withApprovedPages(accounts, pages), complete: !error && !approvedError };
}

/** Null when the accounts couldn't be read in full. */
export async function readUserSocialAccounts(userId: string): Promise<SocialAccount[] | null> {
  const { accounts, complete } = await loadSocialAccounts(userId);
  return complete ? accounts : null;
}

/** Whatever could be read, even after a failure. */
export async function getUserSocialAccounts(userId: string): Promise<SocialAccount[]> {
  return (await loadSocialAccounts(userId)).accounts;
}

// ---------- teams ----------

export async function getUserTeams(userId: string): Promise<Team[]> {
  if (!useSupabase) return mock.teams;
  const supabase = await sb();
  const { data, error } = await supabase.from("teams").select("id, name, referral_code").eq("owner_id", userId);
  if (error) console.error("[db] getUserTeams failed:", userId, error.message);
  return (data ?? []).map((r: any) => ({
    id: r.id, name: r.name, referralCode: r.referral_code, members: 0, commissionEarned: 0,
  }));
}

// ---------- brand funding status ----------

/**
 * Whether a brand has deposited funds (sum of brand_topups > 0).
 * Powers the "Verified funds" badge on campaign cards — clippers can see
 * the money exists before they post. Uses the service role because
 * brand_topups is not clipper-readable under RLS.
 * Fails silently (returns false) so a badge never blocks rendering.
 */
export async function getBrandFundedStatus(brandId: string): Promise<boolean> {
  if (!useSupabase || !brandId) return false;
  try {
    const { createServiceClient } = await import("./supabase/service");
    const svc = createServiceClient();
    if (!svc) return false;
    const { data, error } = await svc
      .from("brand_topups")
      .select("amount")
      .eq("brand_id", brandId);
    if (error) return false;
    const total = (data ?? []).reduce((s: number, t: any) => s + Number(t.amount ?? 0), 0);
    return total > 0;
  } catch {
    return false;
  }
}

/**
 * Batch version for campaign lists — returns the set of brand ids
 * that have deposited funds. One query instead of N.
 */
export async function getFundedBrandIds(brandIds: string[]): Promise<Set<string>> {
  const funded = new Set<string>();
  if (!useSupabase || brandIds.length === 0) return funded;
  try {
    const { createServiceClient } = await import("./supabase/service");
    const svc = createServiceClient();
    if (!svc) return funded;
    const { data, error } = await svc
      .from("brand_topups")
      .select("brand_id, amount")
      .in("brand_id", [...new Set(brandIds)]);
    if (error) {
      console.error("[db] funded brands failed:", error.message);
      return funded;
    }
    const totals = new Map<string, number>();
    for (const t of data ?? []) {
      const id = (t as any).brand_id as string;
      totals.set(id, (totals.get(id) ?? 0) + Number((t as any).amount ?? 0));
    }
    for (const [id, total] of totals) {
      if (total > 0) funded.add(id);
    }
  } catch {
    // fail silently — no badge is better than a broken page
  }
  return funded;
}
