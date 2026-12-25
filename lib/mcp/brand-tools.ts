// Read-only MCP tools for brands (clients). Server-only.
//
// Service role: EVERY query must be scoped to ctx.brandId, which
// authenticateApiKey resolved from brands.owner_id = key owner. Clipper data
// is limited to display names, handles and performance, never emails or
// payout details (same rule as the brand dashboard).
import { postPlatforms } from "../reel-types";
import { countReels } from "../reel-reads";
import { APPROVED_STATUSES } from "../clip-status";
import {
  CLIP_STATUSES, PLATFORMS, ToolInputError, check, dateArg, enumArg, latest, limitArg, num,
  type ToolContext, type ToolDef,
} from "./tools";

const money = (n: number) => Math.round(n * 100) / 100;

function brandId(ctx: ToolContext): string {
  if (!ctx.brandId) throw new Error("This key is not linked to a brand.");
  return ctx.brandId;
}

async function ownCampaign(ctx: ToolContext, slug: unknown) {
  if (typeof slug !== "string" || !slug.trim()) throw new ToolInputError("campaign_slug is required");
  const { data, error } = await ctx.db
    .from("campaigns").select("*").eq("brand_id", brandId(ctx)).eq("slug", slug.trim()).maybeSingle();
  check(error, "campaign");
  if (!data) throw new ToolInputError(`No campaign "${slug}" on your brand. Use list_brand_campaigns to find slugs.`);
  return data as any;
}

/** views / clips / clippers / spend per campaign, from each clip's latest scan. */
async function aggregates(ctx: ToolContext, campaigns: any[]) {
  const out = new Map<string, { views: number; clips: number; clippers: number; spend: number; pendingReview: number }>();
  if (campaigns.length === 0) return out;
  const rate = new Map(campaigns.map((c) => [c.id, num(c.rate_per_100k)]));
  const { data, error } = await ctx.db
    .from("clips")
    .select("campaign_id, user_id, tracking_status, clip_metric_snapshots(views, scanned_at)")
    .in("campaign_id", campaigns.map((c) => c.id))
    .order("scanned_at", { ascending: false, referencedTable: "clip_metric_snapshots" })
    .limit(1, { referencedTable: "clip_metric_snapshots" });
  check(error, "clips");
  const users = new Map<string, Set<string>>();
  for (const r of (data ?? []) as any[]) {
    const a = out.get(r.campaign_id) ?? { views: 0, clips: 0, clippers: 0, spend: 0, pendingReview: 0 };
    if (r.tracking_status === "pending_review") a.pendingReview++;
    out.set(r.campaign_id, a);
    if (!APPROVED_STATUSES.includes(r.tracking_status)) continue;
    const v = latest(r).views;
    a.views += v;
    a.clips++;
    a.spend += (v / 100000) * (rate.get(r.campaign_id) ?? 0);
    const u = users.get(r.campaign_id) ?? new Set();
    u.add(r.user_id);
    users.set(r.campaign_id, u);
  }
  for (const [id, a] of out) { a.clippers = users.get(id)?.size ?? 0; a.spend = money(a.spend); }
  return out;
}

function campaignOut(r: any, a?: { views: number; clips: number; clippers: number; spend: number; pendingReview: number }) {
  return {
    id: r.id, slug: r.slug, name: r.name, status: r.status, type: r.type, category: r.category,
    platforms: postPlatforms({ platforms: r.platforms ?? [], randomiserEnabled: r.randomiser_enabled }), randomiser: Boolean(r.randomiser_enabled),
    ratePer100kViews: num(r.rate_per_100k), budgetCap: r.budget_cap ?? null,
    daysLeft: r.days_left, startDate: r.start_date,
    views: a?.views ?? 0, clips: a?.clips ?? 0, clippers: a?.clippers ?? 0,
    clipsAwaitingReview: a?.pendingReview ?? 0, spend: a?.spend ?? 0,
    url: `https://wondeed.com/brand/campaigns/${r.slug}`,
  };
}

async function displayNames(ctx: ToolContext, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await ctx.db.from("profiles").select("id, display_name").in("id", [...new Set(ids)]);
  check(error, "clipper names");
  return new Map((data ?? []).map((p: any) => [p.id, p.display_name ?? "Clipper"]));
}

export const BRAND_TOOLS: ToolDef[] = [
  {
    name: "get_brand_overview",
    title: "Brand overview",
    description:
      "My brand on Wondeed: funds deposited, spend so far, remaining balance, and totals across all my campaigns (views, clips, clippers, clips awaiting review).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    async run(_args, ctx) {
      const id = brandId(ctx);
      const [{ data: brand, error: e1 }, { data: campaigns, error: e2 }, { data: topups, error: e3 }] = await Promise.all([
        ctx.db.from("brands").select("name, contact_email, created_at").eq("id", id).single(),
        ctx.db.from("campaigns").select("*").eq("brand_id", id),
        ctx.db.from("brand_topups").select("amount").eq("brand_id", id),
      ]);
      check(e1, "brand"); check(e2, "campaigns"); check(e3, "top-ups");
      const aggs = await aggregates(ctx, campaigns ?? []);
      const all = [...aggs.values()];
      const funded = money((topups ?? []).reduce((s: number, t: any) => s + num(t.amount), 0));
      const spent = money(all.reduce((s, a) => s + a.spend, 0));
      const byStatus: Record<string, number> = {};
      for (const c of (campaigns ?? []) as any[]) byStatus[c.status] = (byStatus[c.status] ?? 0) + 1;
      return {
        brand: { name: (brand as any).name, contactEmail: (brand as any).contact_email, since: (brand as any).created_at },
        funds: { deposited: funded, spent, balance: money(funded - spent) },
        campaigns: { total: (campaigns ?? []).length, byStatus },
        totals: {
          views: all.reduce((s, a) => s + a.views, 0),
          clips: all.reduce((s, a) => s + a.clips, 0),
          clipsAwaitingReview: all.reduce((s, a) => s + a.pendingReview, 0),
        },
        note: "Spend = latest verified views ÷ 100k × campaign rate.",
      };
    },
  },

  {
    name: "list_brand_campaigns",
    title: "List my campaigns",
    description: "All campaigns my brand runs (including ones pending approval) with views, clips, clippers and spend.",
    inputSchema: {
      type: "object",
      properties: { status: { type: "string", enum: ["active", "paused", "private", "pending"] } },
      additionalProperties: false,
    },
    async run(args, ctx) {
      const status = enumArg(args.status, ["active", "paused", "private", "pending"] as const, "status");
      let q = ctx.db.from("campaigns").select("*").eq("brand_id", brandId(ctx)).order("created_at", { ascending: false });
      if (status) q = q.eq("status", status);
      const { data, error } = await q;
      check(error, "campaigns");
      const aggs = await aggregates(ctx, data ?? []);
      const campaigns = (data ?? []).map((r: any) => campaignOut(r, aggs.get(r.id)));
      return { campaigns, count: campaigns.length };
    },
  },

  {
    name: "get_brand_campaign",
    title: "Campaign details",
    description: "One of my campaigns by slug: brief, rules, content requirements, bounties, and performance (views, clips, spend).",
    inputSchema: {
      type: "object",
      properties: { campaign_slug: { type: "string" } },
      required: ["campaign_slug"],
      additionalProperties: false,
    },
    async run(args, ctx) {
      const c = await ownCampaign(ctx, args.campaign_slug);
      const [aggs, { data: bounties, error }, reels] = await Promise.all([
        aggregates(ctx, [c]),
        ctx.db.from("bounties").select("name, rate_per_100k, requirements, is_active, budget_cap").eq("campaign_id", c.id),
        countReels(ctx.db, c.id),
      ]);
      check(error, "bounties");
      return {
        ...campaignOut(c, aggs.get(c.id)),
        reels: { uploaded: reels.total, heldByClippersNow: reels.held },
        rules: c.rules,
        eligibility: c.eligibility_type ?? "open",
        minViewsPerPost: c.min_views_per_post,
        contentRequirements: {
          promoFormats: c.promo_formats ?? ["video"], aspectRatios: c.aspect_ratios ?? ["9:16"],
          minDurationSec: c.min_duration_sec ?? null, maxDurationSec: c.max_duration_sec ?? null,
          requiredHashtags: c.required_hashtags ?? [], requiredTags: c.required_tags ?? [],
          sourceMaterialUrl: c.source_material_url ?? null, requiresPreapproval: c.requires_preapproval ?? false,
        },
        bounties: (bounties ?? []).map((b: any) => ({
          name: b.name, ratePer100kViews: num(b.rate_per_100k), requirements: b.requirements,
          active: b.is_active, budgetCap: b.budget_cap ?? null,
        })),
      };
    },
  },

  {
    name: "list_campaign_clips",
    title: "Clips on a campaign",
    description: "Clips posted for one of my campaigns, top by views: clipper name, platform, link, views, likes, comments, status.",
    inputSchema: {
      type: "object",
      properties: {
        campaign_slug: { type: "string" },
        platform: { type: "string", enum: [...PLATFORMS] },
        status: { type: "string", enum: [...CLIP_STATUSES] },
        since: { type: "string", description: "Only clips submitted on or after this ISO date." },
        limit: { type: "integer", minimum: 1, maximum: 200, default: 50 },
      },
      required: ["campaign_slug"],
      additionalProperties: false,
    },
    async run(args, ctx) {
      const c = await ownCampaign(ctx, args.campaign_slug);
      const platform = enumArg(args.platform, PLATFORMS, "platform");
      const status = enumArg(args.status, CLIP_STATUSES, "status");
      const since = dateArg(args.since, "since");
      let q = ctx.db.from("clips")
        .select("id, user_id, platform, post_url, account_handle, tracking_status, submitted_at, clip_metric_snapshots(views, likes, comments, scanned_at)")
        .eq("campaign_id", c.id)
        .order("scanned_at", { ascending: false, referencedTable: "clip_metric_snapshots" })
        .limit(1, { referencedTable: "clip_metric_snapshots" })
        .order("submitted_at", { ascending: false })
        .limit(1000);
      if (platform) q = q.eq("platform", platform);
      if (status) q = q.eq("tracking_status", status);
      if (since) q = q.gte("submitted_at", since);
      const { data, error } = await q;
      check(error, "clips");
      const rows = (data ?? []) as any[];
      const names = await displayNames(ctx, rows.map((r) => r.user_id));
      const clips = rows.map((r) => {
        const m = latest(r);
        return {
          id: r.id, clipper: names.get(r.user_id) ?? "Clipper", platform: r.platform, postUrl: r.post_url,
          accountHandle: r.account_handle, status: r.tracking_status, views: m.views, likes: m.likes,
          comments: m.comments, lastScannedAt: m.scannedAt, submittedAt: r.submitted_at,
        };
      }).sort((a, b) => b.views - a.views).slice(0, limitArg(args.limit, 50, 200));
      return { campaign: { slug: c.slug, name: c.name }, clips, count: clips.length };
    },
  },

  {
    name: "list_campaign_clippers",
    title: "Clippers on a campaign",
    description: "Per-clipper performance on one of my campaigns: clips, views and estimated cost, ranked by views.",
    inputSchema: {
      type: "object",
      properties: { campaign_slug: { type: "string" } },
      required: ["campaign_slug"],
      additionalProperties: false,
    },
    async run(args, ctx) {
      const c = await ownCampaign(ctx, args.campaign_slug);
      const { data, error } = await ctx.db.from("clips")
        .select("user_id, clip_metric_snapshots(views, scanned_at)")
        .eq("campaign_id", c.id)
        .in("tracking_status", APPROVED_STATUSES)
        .order("scanned_at", { ascending: false, referencedTable: "clip_metric_snapshots" })
        .limit(1, { referencedTable: "clip_metric_snapshots" });
      check(error, "clips");
      const by = new Map<string, { clips: number; views: number }>();
      for (const r of (data ?? []) as any[]) {
        const a = by.get(r.user_id) ?? { clips: 0, views: 0 };
        a.clips++; a.views += latest(r).views;
        by.set(r.user_id, a);
      }
      const names = await displayNames(ctx, [...by.keys()]);
      const rate = num(c.rate_per_100k);
      const clippers = [...by.entries()].map(([id, a]) => ({
        clipper: names.get(id) ?? "Clipper", clips: a.clips, views: a.views, cost: money((a.views / 100000) * rate),
      })).sort((x, y) => y.views - x.views);
      return { campaign: { slug: c.slug, name: c.name }, clippers, count: clippers.length };
    },
  },

  {
    name: "list_brand_topups",
    title: "Funding history",
    description: "Deposits recorded to my brand's balance (amount, method, reference, date).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    async run(_args, ctx) {
      const { data, error } = await ctx.db.from("brand_topups")
        .select("amount, method, reference, created_at").eq("brand_id", brandId(ctx)).order("created_at", { ascending: false });
      check(error, "top-ups");
      const topups = (data ?? []).map((t: any) => ({ amount: num(t.amount), method: t.method, reference: t.reference, date: t.created_at }));
      return { topups, total: money(topups.reduce((s, t) => s + t.amount, 0)) };
    },
  },
];
