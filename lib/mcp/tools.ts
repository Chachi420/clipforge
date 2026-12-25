// Read-only MCP tools for clippers. Server-only.
//
// Every query runs with the service role, so EVERY query here must be scoped
// to `ctx.userId` (own rows) or mirror the public RLS rule (campaigns and
// bounties that are not pending). Never return another user's data, emails,
// raw payout addresses or payment identifiers.
import { postPlatforms } from "../reel-types";
import { loadHeldReel } from "../reel-reads";
import type { SupabaseClient } from "@supabase/supabase-js";
import { payoutMethodsOf } from "../campaign-payout-methods";
import { withApprovedPages } from "../approved-accounts";
import { bestVerifiedFollowers, isHiddenFrom } from "../campaign-visibility";

export interface ToolContext {
  userId: string;
  db: SupabaseClient;
  /** Brand keys only: the brand the key owner runs (verified at auth). */
  brandId?: string;
}

type JsonSchema = Record<string, unknown>;

export interface ToolDef {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema;
  run: (args: Record<string, any>, ctx: ToolContext) => Promise<unknown>;
}

export class ToolInputError extends Error {}

export const PLATFORMS = ["tiktok", "instagram", "youtube", "x"] as const;
export const CLIP_STATUSES = ["pending_review", "tracking", "not_tracking", "flagged"] as const;

export function limitArg(v: unknown, def: number, max: number): number {
  const n = Number(v ?? def);
  if (!Number.isFinite(n) || n < 1) return def;
  return Math.min(Math.floor(n), max);
}

export function enumArg<T extends string>(v: unknown, allowed: readonly T[], name: string): T | undefined {
  if (v == null || v === "") return undefined;
  if (typeof v !== "string" || !allowed.includes(v as T)) {
    throw new ToolInputError(`${name} must be one of: ${allowed.join(", ")}`);
  }
  return v as T;
}

export function dateArg(v: unknown, name: string): string | undefined {
  if (v == null || v === "") return undefined;
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) throw new ToolInputError(`${name} must be an ISO date like 2026-11-01`);
  return d.toISOString();
}

export function check(error: { message: string } | null, what: string) {
  if (error) {
    console.error(`[mcp] ${what} failed:`, error.message);
    throw new Error(`Could not load ${what}. Please try again.`);
  }
}

export const num = (v: unknown) => Number(v ?? 0);

export function latest(row: any) {
  const s = Array.isArray(row.clip_metric_snapshots) ? row.clip_metric_snapshots[0] : row.clip_metric_snapshots;
  return {
    views: num(s?.views), likes: num(s?.likes), comments: num(s?.comments),
    scannedAt: s?.scanned_at ?? null,
  };
}

function campaignSummary(r: any, joined: Set<string>) {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    status: r.status,
    type: r.type,
    category: r.category,
    platforms: postPlatforms({ platforms: r.platforms ?? [], randomiserEnabled: r.randomiser_enabled }),
    randomiser: Boolean(r.randomiser_enabled),
    ratePer100kViews: num(r.rate_per_100k),
    platformRates: r.platform_rates ?? null,
    payoutMethods: payoutMethodsOf(r),
    minViewsPerPost: r.min_views_per_post,
    daysLeft: r.days_left,
    budgetCap: r.budget_cap ?? null,
    eligibility: r.eligibility_type ?? "open",
    joined: joined.has(r.id),
    url: `https://wondeed.com/dashboard/campaigns/${r.slug}`,
  };
}

async function joinedCampaignIds(ctx: ToolContext): Promise<Set<string>> {
  const { data, error } = await ctx.db.from("campaign_members").select("campaign_id").eq("user_id", ctx.userId);
  check(error, "campaign memberships");
  return new Set((data ?? []).map((r: any) => r.campaign_id));
}

const CLIP_COLUMNS = `
  id, campaign_id, bounty_id, platform, post_url, account_handle, streamer_name,
  tracking_status, review_note, payout, submitted_at,
  campaigns ( slug, name ),
  clip_metric_snapshots ( views, likes, comments, scanned_at )
`;

function clipOut(r: any) {
  const m = latest(r);
  const c = Array.isArray(r.campaigns) ? r.campaigns[0] : r.campaigns;
  return {
    id: r.id,
    campaign: c ? { slug: c.slug, name: c.name } : null,
    platform: r.platform,
    postUrl: r.post_url,
    accountHandle: r.account_handle,
    status: r.tracking_status,
    reviewNote: r.review_note ?? null,
    views: m.views,
    likes: m.likes,
    comments: m.comments,
    engagementPct: m.views ? Math.round(((m.likes + m.comments) / m.views) * 1000) / 10 : 0,
    lastScannedAt: m.scannedAt,
    payout: num(r.payout),
    submittedAt: r.submitted_at,
  };
}

async function campaignIdForSlug(ctx: ToolContext, slug: string): Promise<string> {
  const { data, error } = await ctx.db.from("campaigns").select("id").eq("slug", slug).neq("status", "pending").maybeSingle();
  check(error, "campaign");
  if (!data) throw new ToolInputError(`No campaign with slug "${slug}". Use list_campaigns to find slugs.`);
  return (data as any).id;
}

// ------------------------------------------------------------------------

export const CLIPPER_TOOLS: ToolDef[] = [
  {
    name: "get_my_profile",
    title: "My Wondeed profile",
    description:
      "The signed-in clipper's Wondeed profile: display name, account status, join date, and lifetime clip totals (clips, views, earnings).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    async run(_args, ctx) {
      const { data: p, error } = await ctx.db
        .from("profiles")
        .select("display_name, bio, status, role, joined_at, public_profile")
        .eq("id", ctx.userId)
        .single();
      check(error, "profile");
      const { data: clips, error: e2 } = await ctx.db
        .from("clips")
        .select("payout, tracking_status, clip_metric_snapshots(views, scanned_at)")
        .eq("user_id", ctx.userId)
        .order("scanned_at", { ascending: false, referencedTable: "clip_metric_snapshots" })
        .limit(1, { referencedTable: "clip_metric_snapshots" });
      check(e2, "clips");
      const rows = clips ?? [];
      const row = p as any;
      return {
        displayName: row.display_name,
        bio: row.bio,
        status: row.status,
        role: row.role,
        joinedAt: row.joined_at,
        publicProfile: !!row.public_profile,
        publicProfileUrl: row.public_profile ? `https://wondeed.com/u/${ctx.userId}` : null,
        totals: {
          clips: rows.length,
          views: rows.reduce((s: number, r: any) => s + latest(r).views, 0),
          earnings: Math.round(rows.reduce((s: number, r: any) => s + num(r.payout), 0) * 100) / 100,
        },
      };
    },
  },

  {
    name: "list_campaigns",
    title: "List campaigns",
    description:
      "Campaigns on Wondeed a clipper can post for, with pay rates per 100k views, platforms and eligibility. Set joined_only to see only campaigns the clipper has joined.",
    inputSchema: {
      type: "object",
      properties: {
        joined_only: { type: "boolean", description: "Only campaigns I have joined." },
        status: { type: "string", enum: ["active", "paused", "private"], description: "Filter by campaign status." },
        platform: { type: "string", enum: [...PLATFORMS], description: "Only campaigns that accept this platform." },
        search: { type: "string", description: "Match on campaign name or category." },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 25 },
      },
      additionalProperties: false,
    },
    async run(args, ctx) {
      const status = enumArg(args.status, ["active", "paused", "private"] as const, "status");
      const platform = enumArg(args.platform, PLATFORMS, "platform");
      const joined = await joinedCampaignIds(ctx);
      if (args.joined_only && joined.size === 0) return { campaigns: [], count: 0 };

      let q = ctx.db.from("campaigns").select("*").neq("status", "pending").order("created_at", { ascending: false });
      if (status) q = q.eq("status", status);
      if (platform) q = q.contains("platforms", [platform]);
      if (args.joined_only) q = q.in("id", [...joined]);
      if (typeof args.search === "string" && args.search.trim()) {
        const s = args.search.trim().replace(/[%,()]/g, " ").slice(0, 60);
        q = q.or(`name.ilike.%${s}%,category.ilike.%${s}%`);
      }
      const { data, error } = await q.limit(limitArg(args.limit, 25, 100));
      check(error, "campaigns");
      // ponytail: filtered after the limit, so a page can come back short; filter in SQL if that matters.
      const rows = (data ?? []) as any[];
      const gated = rows.some((r) => r.visibility_min_followers && !joined.has(r.id));
      const best = gated ? await bestVerifiedFollowers(ctx.db, ctx.userId) : 0;
      const campaigns = rows
        .filter((r: any) => !isHiddenFrom(r.visibility_min_followers, best, joined.has(r.id)))
        .map((r) => campaignSummary(r, joined))
        // A randomiser campaign takes no TikTok even when its row lists it.
        .filter((c) => !platform || c.platforms.includes(platform));
      return { campaigns, count: campaigns.length };
    },
  },

  {
    name: "get_campaign",
    title: "Campaign details",
    description:
      "Full brief for one campaign by slug: rules, content requirements (formats, aspect ratios, duration, hashtags), bounties, and my own clips and earnings in it.",
    inputSchema: {
      type: "object",
      properties: { slug: { type: "string", description: "Campaign slug, from list_campaigns." } },
      required: ["slug"],
      additionalProperties: false,
    },
    async run(args, ctx) {
      if (typeof args.slug !== "string" || !args.slug.trim()) throw new ToolInputError("slug is required");
      const { data: c, error } = await ctx.db
        .from("campaigns").select("*").eq("slug", args.slug.trim()).neq("status", "pending").maybeSingle();
      check(error, "campaign");
      if (!c) throw new ToolInputError(`No campaign with slug "${args.slug}". Use list_campaigns to find slugs.`);
      const r = c as any;
      const joined = await joinedCampaignIds(ctx);
      if (
        r.visibility_min_followers &&
        !joined.has(r.id) &&
        isHiddenFrom(r.visibility_min_followers, await bestVerifiedFollowers(ctx.db, ctx.userId), false)
      ) {
        throw new ToolInputError(`No campaign with slug "${args.slug}". Use list_campaigns to find slugs.`);
      }

      const [{ data: bounties, error: e1 }, { data: clips, error: e2 }] = await Promise.all([
        ctx.db.from("bounties").select("id, name, rate_per_100k, requirements, is_active, budget_cap").eq("campaign_id", r.id),
        ctx.db.from("clips").select(CLIP_COLUMNS).eq("user_id", ctx.userId).eq("campaign_id", r.id)
          .order("scanned_at", { ascending: false, referencedTable: "clip_metric_snapshots" })
          .limit(1, { referencedTable: "clip_metric_snapshots" })
          .order("submitted_at", { ascending: false }),
      ]);
      check(e1, "bounties");
      check(e2, "clips");
      const mine = (clips ?? []).map(clipOut);
      // Read-only: shows the reel this clipper holds; getting one is on the website or Discord /reel.
      const myReel = r.randomiser_enabled && joined.has(r.id) ? await loadHeldReel(ctx.db, r.id, ctx.userId) : null;

      return {
        ...campaignSummary(r, joined),
        rules: r.rules,
        startDate: r.start_date,
        minViewsTotal: r.min_views_total,
        minFollowers: r.min_followers ?? null,
        minAvgViews: r.min_avg_views ?? null,
        accountLimit: r.account_limit ?? null,
        contentRequirements: {
          promoFormats: r.promo_formats ?? ["video"],
          aspectRatios: r.aspect_ratios ?? ["9:16"],
          minDurationSec: r.min_duration_sec ?? null,
          maxDurationSec: r.max_duration_sec ?? null,
          requiredHashtags: r.required_hashtags ?? [],
          requiredTags: r.required_tags ?? [],
          sourceMaterialUrl: r.source_material_url ?? null,
          minClipsExpected: r.min_clips_expected ?? 1,
          requiresPreapproval: r.requires_preapproval ?? false,
        },
        bounties: (bounties ?? []).map((b: any) => ({
          id: b.id, name: b.name, ratePer100kViews: num(b.rate_per_100k),
          requirements: b.requirements, active: b.is_active, budgetCap: b.budget_cap ?? null,
        })),
        ...(r.randomiser_enabled
          ? {
              randomiser: {
                howItWorks: "Each clipper holds one reel (a finished video) at a time: get it with /reel in Discord or Get a reel on the campaign page, post it on Instagram and/or YouTube, then submit both links in one go.",
                myReel,
              },
            }
          : {}),
        myClips: {
          count: mine.length,
          views: mine.reduce((s, x) => s + x.views, 0),
          earnings: Math.round(mine.reduce((s, x) => s + x.payout, 0) * 100) / 100,
          clips: mine.slice(0, 50),
        },
      };
    },
  },

  {
    name: "list_my_clips",
    title: "List my clips",
    description:
      "My submitted clips with the latest views, likes, comments, review status and payout. Filter by campaign, platform, status or submission date.",
    inputSchema: {
      type: "object",
      properties: {
        campaign_slug: { type: "string", description: "Only clips for this campaign." },
        platform: { type: "string", enum: [...PLATFORMS] },
        status: { type: "string", enum: [...CLIP_STATUSES], description: "Review / tracking status." },
        since: { type: "string", description: "Only clips submitted on or after this ISO date." },
        limit: { type: "integer", minimum: 1, maximum: 200, default: 50 },
      },
      additionalProperties: false,
    },
    async run(args, ctx) {
      const platform = enumArg(args.platform, PLATFORMS, "platform");
      const status = enumArg(args.status, CLIP_STATUSES, "status");
      const since = dateArg(args.since, "since");
      let q = ctx.db.from("clips").select(CLIP_COLUMNS).eq("user_id", ctx.userId)
        .order("scanned_at", { ascending: false, referencedTable: "clip_metric_snapshots" })
        .limit(1, { referencedTable: "clip_metric_snapshots" })
        .order("submitted_at", { ascending: false });
      if (typeof args.campaign_slug === "string" && args.campaign_slug.trim()) {
        q = q.eq("campaign_id", await campaignIdForSlug(ctx, args.campaign_slug.trim()));
      }
      if (platform) q = q.eq("platform", platform);
      if (status) q = q.eq("tracking_status", status);
      if (since) q = q.gte("submitted_at", since);
      const { data, error } = await q.limit(limitArg(args.limit, 50, 200));
      check(error, "clips");
      const clips = (data ?? []).map(clipOut);
      return { clips, count: clips.length };
    },
  },

  {
    name: "get_clip_history",
    title: "Clip view history",
    description: "Every metrics scan for one of my clips (views, likes, comments over time), oldest first.",
    inputSchema: {
      type: "object",
      properties: { clip_id: { type: "string", description: "Clip id, from list_my_clips." } },
      required: ["clip_id"],
      additionalProperties: false,
    },
    async run(args, ctx) {
      if (typeof args.clip_id !== "string" || !/^[0-9a-f-]{36}$/i.test(args.clip_id)) {
        throw new ToolInputError("clip_id must be a clip id from list_my_clips");
      }
      const { data: clip, error } = await ctx.db
        .from("clips").select(CLIP_COLUMNS).eq("id", args.clip_id).eq("user_id", ctx.userId)
        .order("scanned_at", { ascending: false, referencedTable: "clip_metric_snapshots" })
        .limit(1, { referencedTable: "clip_metric_snapshots" })
        .maybeSingle();
      check(error, "clip");
      if (!clip) throw new ToolInputError("No clip with that id on your account.");
      const { data: snaps, error: e2 } = await ctx.db
        .from("clip_metric_snapshots").select("scanned_at, views, likes, comments")
        .eq("clip_id", args.clip_id).order("scanned_at", { ascending: true }).limit(500);
      check(e2, "clip history");
      return {
        clip: clipOut(clip),
        history: (snaps ?? []).map((s: any) => ({
          scannedAt: s.scanned_at, views: num(s.views), likes: num(s.likes), comments: num(s.comments),
        })),
      };
    },
  },

  {
    name: "get_earnings_summary",
    title: "Earnings summary",
    description:
      "My clip earnings and views totalled overall, per campaign, per platform and per status, plus payout-cycle amounts (pending vs paid).",
    inputSchema: {
      type: "object",
      properties: { since: { type: "string", description: "Only count clips submitted on or after this ISO date." } },
      additionalProperties: false,
    },
    async run(args, ctx) {
      const since = dateArg(args.since, "since");
      let q = ctx.db.from("clips")
        .select("platform, tracking_status, payout, submitted_at, campaigns(slug, name), clip_metric_snapshots(views, scanned_at)")
        .eq("user_id", ctx.userId)
        .order("scanned_at", { ascending: false, referencedTable: "clip_metric_snapshots" })
        .limit(1, { referencedTable: "clip_metric_snapshots" });
      if (since) q = q.gte("submitted_at", since);
      const { data, error } = await q;
      check(error, "clips");

      type Bucket = { clips: number; views: number; earnings: number };
      const add = (m: Map<string, Bucket & Record<string, unknown>>, k: string, views: number, pay: number, extra = {}) => {
        const b = m.get(k) ?? { clips: 0, views: 0, earnings: 0, ...extra };
        b.clips++; b.views += views; b.earnings += pay;
        m.set(k, b);
      };
      const byCampaign = new Map<string, any>();
      const byPlatform = new Map<string, any>();
      const byStatus = new Map<string, any>();
      const total: Bucket = { clips: 0, views: 0, earnings: 0 };
      for (const r of (data ?? []) as any[]) {
        const views = latest(r).views;
        const pay = num(r.payout);
        const c = Array.isArray(r.campaigns) ? r.campaigns[0] : r.campaigns;
        total.clips++; total.views += views; total.earnings += pay;
        add(byCampaign, c?.slug ?? "unknown", views, pay, { name: c?.name ?? "Unknown" });
        add(byPlatform, r.platform, views, pay);
        add(byStatus, r.tracking_status, views, pay);
      }
      const round = (b: any) => ({ ...b, earnings: Math.round(b.earnings * 100) / 100 });
      const toList = (m: Map<string, any>, key: string) =>
        [...m.entries()].map(([k, v]) => round({ [key]: k, ...v })).sort((a, b) => b.earnings - a.earnings);

      const { data: payouts, error: e2 } = await ctx.db
        .from("payouts").select("estimated_amount, final_amount, status").eq("user_id", ctx.userId);
      check(e2, "payouts");
      let pending = 0, paid = 0;
      for (const p of (payouts ?? []) as any[]) {
        const amt = num(p.final_amount ?? p.estimated_amount);
        if (p.status === "paid") paid += amt; else pending += amt;
      }

      return {
        since: since ?? null,
        total: round(total),
        byCampaign: toList(byCampaign, "campaignSlug"),
        byPlatform: toList(byPlatform, "platform"),
        byStatus: toList(byStatus, "status"),
        payoutCycles: { pending: Math.round(pending * 100) / 100, paid: Math.round(paid * 100) / 100 },
      };
    },
  },

  {
    name: "list_my_payouts",
    title: "List my payouts",
    description: "My payout records per campaign cycle: period, estimated / final amount, views, clips and whether it has been paid.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["pending", "paid"] },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 25 },
      },
      additionalProperties: false,
    },
    async run(args, ctx) {
      const status = enumArg(args.status, ["pending", "paid"] as const, "status");
      let q = ctx.db.from("payouts")
        .select("estimated_amount, final_amount, status, method, total_views, total_clips, created_at, payout_cycles!inner(cycle_number, period_start, period_end, status, campaigns!inner(slug, name))")
        .eq("user_id", ctx.userId)
        .order("created_at", { ascending: false });
      if (status) q = q.eq("status", status);
      const { data, error } = await q.limit(limitArg(args.limit, 25, 100));
      check(error, "payouts");
      const payouts = (data ?? []).map((r: any) => {
        const c = r.payout_cycles;
        return {
          campaign: { slug: c.campaigns.slug, name: c.campaigns.name },
          cycle: c.cycle_number,
          periodStart: c.period_start,
          periodEnd: c.period_end,
          cycleStatus: c.status,
          estimatedAmount: num(r.estimated_amount),
          finalAmount: r.final_amount != null ? num(r.final_amount) : null,
          status: r.status,
          method: r.method,
          totalViews: num(r.total_views),
          totalClips: num(r.total_clips),
        };
      });
      return { payouts, count: payouts.length };
    },
  },

  {
    name: "list_my_accounts",
    title: "List my social accounts",
    description: "My social accounts (TikTok, Instagram, YouTube, X), including pages added from an approved clip: handle, whether it is verified (bio code) or approved, and follower count.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    async run(_args, ctx) {
      const [connected, approved] = await Promise.all([
        ctx.db
          .from("social_accounts").select("id, platform, handle, verified, follower_count, verified_at, connected_at")
          .eq("user_id", ctx.userId).order("connected_at"),
        ctx.db
          .from("clips").select("platform, account_handle")
          .eq("user_id", ctx.userId).eq("tracking_status", "tracking")
          .order("submitted_at", { ascending: false }).limit(1000),
      ]);
      check(connected.error, "social accounts");
      check(approved.error, "approved clips");
      const connectedAt = new Map((connected.data ?? []).map((r: any) => [r.id, r.connected_at]));
      const accounts = withApprovedPages(
        (connected.data ?? []).map((r: any) => ({
          id: r.id, platform: r.platform, handle: r.handle, verified: r.verified,
          verificationCode: "", followerCount: num(r.follower_count), verifiedAt: r.verified_at,
        })),
        (approved.data ?? []).map((r: any) => ({ platform: r.platform, accountHandle: r.account_handle ?? "" }))
      ).map((a) => ({
        platform: a.platform, handle: a.handle, verified: a.verified, approved: !!a.approved,
        followers: a.followerCount, verifiedAt: a.verifiedAt, connectedAt: connectedAt.get(a.id) ?? null,
      }));
      return { accounts, count: accounts.length };
    },
  },

  {
    name: "list_my_notifications",
    title: "List my notifications",
    description: "My recent Wondeed notifications (clip approvals, payouts, campaign news), newest first.",
    inputSchema: {
      type: "object",
      properties: {
        unread_only: { type: "boolean" },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 20 },
      },
      additionalProperties: false,
    },
    async run(args, ctx) {
      let q = ctx.db.from("notifications").select("type, title, body, is_read, created_at")
        .eq("user_id", ctx.userId).order("created_at", { ascending: false });
      if (args.unread_only) q = q.eq("is_read", false);
      const { data, error } = await q.limit(limitArg(args.limit, 20, 100));
      check(error, "notifications");
      const notifications = (data ?? []).map((r: any) => ({
        type: r.type, title: r.title, body: r.body, read: r.is_read, createdAt: r.created_at,
      }));
      return { notifications, count: notifications.length };
    },
  },
];


