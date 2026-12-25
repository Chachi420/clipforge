// Read-only MCP tools for the Wondeed admin. Server-only.
//
// Only reachable with an admin key, and authenticateApiKey re-checks on every
// request that the key owner is THE admin account (lib/admin.ts: one email,
// confirmed, Google sign-in). These tools read platform-wide but never write.
// Payout addresses and payment identifiers are masked even here, so a leaked
// key can't be used to harvest them.
import { postPlatforms } from "../reel-types";
import { loadReelRanking } from "../reel-reads";
import {
  CLIP_STATUSES, PLATFORMS, ToolInputError, check, dateArg, enumArg, latest, limitArg, num,
  type ToolDef,
} from "./tools";

const money = (n: number) => Math.round(n * 100) / 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mask(v: string | null | undefined): string | null {
  if (!v) return null;
  if (v.includes("@")) { const [u, d] = v.split("@"); return `${u.slice(0, 2)}***@${d}`; }
  return v.length <= 8 ? "****" : `${v.slice(0, 4)}…${v.slice(-4)}`;
}

function cleanSearch(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  return v.trim().replace(/[%,()*]/g, " ").slice(0, 80);
}

const one = (x: any) => (Array.isArray(x) ? x[0] : x);

export const ADMIN_TOOLS: ToolDef[] = [
  {
    name: "admin_get_overview",
    title: "Platform overview",
    description:
      "Wondeed at a glance: users by role, campaigns by status, clips by status, the review queue (clips, account verifications, brand requests), and payouts pending vs paid.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    async run(_args, ctx) {
      const count = async (table: string, f: (q: any) => any) => {
        const { count: c, error } = await f(ctx.db.from(table).select("*", { count: "exact", head: true }));
        check(error, table);
        return c ?? 0;
      };
      const [clippers, brands, admins, pendingVerifications, pendingBrandRequests] = await Promise.all([
        count("profiles", (q) => q.eq("role", "clipper")),
        count("profiles", (q) => q.eq("role", "brand")),
        count("profiles", (q) => q.eq("role", "admin")),
        count("social_accounts", (q) => q.eq("verified", false).not("verification_requested_at", "is", null)),
        count("brand_requests", (q) => q.eq("status", "pending")),
      ]);
      const campaignStatuses = ["active", "paused", "private", "pending"];
      const campaignCounts = await Promise.all(campaignStatuses.map((s) => count("campaigns", (q) => q.eq("status", s))));
      const clipCounts = await Promise.all(CLIP_STATUSES.map((s) => count("clips", (q) => q.eq("tracking_status", s))));
      const { data: payouts, error } = await ctx.db.from("payouts").select("estimated_amount, final_amount, status");
      check(error, "payouts");
      let pending = 0, paid = 0;
      for (const p of (payouts ?? []) as any[]) {
        const a = num(p.final_amount ?? p.estimated_amount);
        if (p.status === "paid") paid += a; else pending += a;
      }
      return {
        users: { clippers, brands, admins },
        campaigns: Object.fromEntries(campaignStatuses.map((s, i) => [s, campaignCounts[i]])),
        clips: Object.fromEntries(CLIP_STATUSES.map((s, i) => [s, clipCounts[i]])),
        reviewQueue: {
          clipsPendingReview: clipCounts[CLIP_STATUSES.indexOf("pending_review")],
          campaignsPendingApproval: campaignCounts[campaignStatuses.indexOf("pending")],
          accountVerifications: pendingVerifications,
          brandRequests: pendingBrandRequests,
        },
        payouts: { pending: money(pending), paid: money(paid) },
      };
    },
  },

  {
    name: "admin_list_users",
    title: "List users",
    description: "Wondeed users (clippers, brands, admins) with email, role, status and join date. Search by name or email.",
    inputSchema: {
      type: "object",
      properties: {
        role: { type: "string", enum: ["clipper", "brand", "admin"] },
        status: { type: "string", enum: ["active", "suspended"] },
        search: { type: "string", description: "Match on display name or email." },
        limit: { type: "integer", minimum: 1, maximum: 500, default: 50 },
      },
      additionalProperties: false,
    },
    async run(args, ctx) {
      const role = enumArg(args.role, ["clipper", "brand", "admin"] as const, "role");
      const status = enumArg(args.status, ["active", "suspended"] as const, "status");
      let q = ctx.db.from("profiles").select("id, email, display_name, role, status, provider, joined_at")
        .order("joined_at", { ascending: false });
      if (role) q = q.eq("role", role);
      if (status) q = q.eq("status", status);
      const s = cleanSearch(args.search);
      if (s) q = q.or(`display_name.ilike.%${s}%,email.ilike.%${s}%`);
      const { data, error } = await q.limit(limitArg(args.limit, 50, 500));
      check(error, "users");
      const users = (data ?? []).map((u: any) => ({
        id: u.id, email: u.email, displayName: u.display_name, role: u.role, status: u.status,
        provider: u.provider, joinedAt: u.joined_at,
      }));
      return { users, count: users.length };
    },
  },

  {
    name: "admin_get_user",
    title: "User details",
    description: "Everything about one user by id or email: profile, social accounts, clip totals, payouts, and their brand if they are a client.",
    inputSchema: {
      type: "object",
      properties: {
        user_id: { type: "string" },
        email: { type: "string" },
      },
      additionalProperties: false,
    },
    async run(args, ctx) {
      let q = ctx.db.from("profiles").select("id, email, display_name, bio, role, status, provider, joined_at, public_profile");
      if (typeof args.user_id === "string" && UUID.test(args.user_id)) q = q.eq("id", args.user_id);
      else if (typeof args.email === "string" && args.email.includes("@")) q = q.ilike("email", args.email.trim());
      else throw new ToolInputError("Give user_id (a uuid) or email.");
      const { data: p, error } = await q.maybeSingle();
      check(error, "user");
      if (!p) throw new ToolInputError("No user found.");
      const u = p as any;
      const [{ data: accounts, error: e1 }, { data: clips, error: e2 }, { data: payouts, error: e3 }, { data: brand, error: e4 }] = await Promise.all([
        ctx.db.from("social_accounts").select("platform, handle, verified, follower_count, verified_at").eq("user_id", u.id),
        ctx.db.from("clips").select("tracking_status, payout, clip_metric_snapshots(views, scanned_at)").eq("user_id", u.id)
          .order("scanned_at", { ascending: false, referencedTable: "clip_metric_snapshots" })
          .limit(1, { referencedTable: "clip_metric_snapshots" }),
        ctx.db.from("payouts").select("estimated_amount, final_amount, status").eq("user_id", u.id),
        ctx.db.from("brands").select("id, name, status, created_at").eq("owner_id", u.id).maybeSingle(),
      ]);
      check(e1, "social accounts"); check(e2, "clips"); check(e3, "payouts"); check(e4, "brand");
      const byStatus: Record<string, number> = {};
      let views = 0, earnings = 0;
      for (const c of (clips ?? []) as any[]) {
        byStatus[c.tracking_status] = (byStatus[c.tracking_status] ?? 0) + 1;
        views += latest(c).views; earnings += num(c.payout);
      }
      let pending = 0, paid = 0;
      for (const x of (payouts ?? []) as any[]) {
        const a = num(x.final_amount ?? x.estimated_amount);
        if (x.status === "paid") paid += a; else pending += a;
      }
      return {
        id: u.id, email: u.email, displayName: u.display_name, bio: u.bio, role: u.role, status: u.status,
        provider: u.provider, joinedAt: u.joined_at, publicProfile: !!u.public_profile,
        socialAccounts: (accounts ?? []).map((a: any) => ({
          platform: a.platform, handle: a.handle, verified: a.verified, followers: num(a.follower_count), verifiedAt: a.verified_at,
        })),
        clips: { total: (clips ?? []).length, byStatus, views, earnings: money(earnings) },
        payouts: { pending: money(pending), paid: money(paid) },
        brand: brand ? { id: (brand as any).id, name: (brand as any).name, status: (brand as any).status, since: (brand as any).created_at } : null,
      };
    },
  },

  {
    name: "admin_list_clips",
    title: "List clips",
    description: "Clips across the platform with clipper, campaign, platform, link, latest views and status. Use status=pending_review for the review queue.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: [...CLIP_STATUSES] },
        campaign_slug: { type: "string" },
        platform: { type: "string", enum: [...PLATFORMS] },
        user_id: { type: "string" },
        since: { type: "string", description: "Submitted on or after this ISO date." },
        limit: { type: "integer", minimum: 1, maximum: 500, default: 50 },
      },
      additionalProperties: false,
    },
    async run(args, ctx) {
      const status = enumArg(args.status, CLIP_STATUSES, "status");
      const platform = enumArg(args.platform, PLATFORMS, "platform");
      const since = dateArg(args.since, "since");
      let q = ctx.db.from("clips")
        .select("id, user_id, platform, post_url, account_handle, tracking_status, review_note, payout, submitted_at, campaigns(slug, name), profiles!user_id(display_name, email), clip_metric_snapshots(views, likes, comments, scanned_at)")
        .order("scanned_at", { ascending: false, referencedTable: "clip_metric_snapshots" })
        .limit(1, { referencedTable: "clip_metric_snapshots" })
        .order("submitted_at", { ascending: false });
      if (status) q = q.eq("tracking_status", status);
      if (platform) q = q.eq("platform", platform);
      if (since) q = q.gte("submitted_at", since);
      if (typeof args.user_id === "string" && UUID.test(args.user_id)) q = q.eq("user_id", args.user_id);
      if (typeof args.campaign_slug === "string" && args.campaign_slug.trim()) {
        const { data: c, error } = await ctx.db.from("campaigns").select("id").eq("slug", args.campaign_slug.trim()).maybeSingle();
        check(error, "campaign");
        if (!c) throw new ToolInputError(`No campaign "${args.campaign_slug}".`);
        q = q.eq("campaign_id", (c as any).id);
      }
      const { data, error } = await q.limit(limitArg(args.limit, 50, 500));
      check(error, "clips");
      const clips = (data ?? []).map((r: any) => {
        const m = latest(r);
        const c = one(r.campaigns);
        const p = one(r.profiles);
        return {
          id: r.id, clipper: { id: r.user_id, name: p?.display_name ?? null, email: p?.email ?? null },
          campaign: c ? { slug: c.slug, name: c.name } : null, platform: r.platform, postUrl: r.post_url,
          accountHandle: r.account_handle, status: r.tracking_status, reviewNote: r.review_note ?? null,
          views: m.views, likes: m.likes, comments: m.comments, lastScannedAt: m.scannedAt,
          payout: num(r.payout), submittedAt: r.submitted_at,
        };
      });
      return { clips, count: clips.length };
    },
  },

  {
    name: "admin_list_campaigns",
    title: "List campaigns",
    description: "All campaigns, including briefs pending approval, with brand, rate, budget and status.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["active", "paused", "private", "pending"] },
        search: { type: "string", description: "Match on campaign name or category." },
        limit: { type: "integer", minimum: 1, maximum: 200, default: 50 },
      },
      additionalProperties: false,
    },
    async run(args, ctx) {
      const status = enumArg(args.status, ["active", "paused", "private", "pending"] as const, "status");
      let q = ctx.db.from("campaigns").select("*, brands(name)").order("created_at", { ascending: false });
      if (status) q = q.eq("status", status);
      const s = cleanSearch(args.search);
      if (s) q = q.or(`name.ilike.%${s}%,category.ilike.%${s}%`);
      const { data, error } = await q.limit(limitArg(args.limit, 50, 200));
      check(error, "campaigns");
      const campaigns = (data ?? []).map((r: any) => ({
        id: r.id, slug: r.slug, name: r.name, brand: one(r.brands)?.name ?? null, status: r.status, type: r.type,
        category: r.category, platforms: postPlatforms({ platforms: r.platforms ?? [], randomiserEnabled: r.randomiser_enabled }), randomiser: Boolean(r.randomiser_enabled),
        ratePer100kViews: num(r.rate_per_100k),
        budgetCap: r.budget_cap ?? null, daysLeft: r.days_left, createdAt: r.created_at,
      }));
      return { campaigns, count: campaigns.length };
    },
  },

  {
    name: "admin_list_brands",
    title: "List brands",
    description: "Client brands with owner email, status, total funds deposited and number of campaigns.",
    inputSchema: {
      type: "object",
      properties: { status: { type: "string", enum: ["active", "suspended"] } },
      additionalProperties: false,
    },
    async run(args, ctx) {
      const status = enumArg(args.status, ["active", "suspended"] as const, "status");
      let q = ctx.db.from("brands").select("id, name, status, contact_email, created_at, profiles(email)").order("created_at", { ascending: false });
      if (status) q = q.eq("status", status);
      const { data, error } = await q;
      check(error, "brands");
      const ids = (data ?? []).map((b: any) => b.id);
      const [{ data: topups, error: e1 }, { data: camps, error: e2 }] = ids.length
        ? await Promise.all([
            ctx.db.from("brand_topups").select("brand_id, amount").in("brand_id", ids),
            ctx.db.from("campaigns").select("brand_id").in("brand_id", ids),
          ])
        : [{ data: [], error: null }, { data: [], error: null }] as any;
      check(e1, "top-ups"); check(e2, "campaigns");
      const funded = new Map<string, number>();
      for (const t of (topups ?? []) as any[]) funded.set(t.brand_id, (funded.get(t.brand_id) ?? 0) + num(t.amount));
      const nCamps = new Map<string, number>();
      for (const c of (camps ?? []) as any[]) nCamps.set(c.brand_id, (nCamps.get(c.brand_id) ?? 0) + 1);
      const brands = (data ?? []).map((b: any) => ({
        id: b.id, name: b.name, status: b.status, ownerEmail: one(b.profiles)?.email ?? null,
        contactEmail: b.contact_email, since: b.created_at,
        fundsDeposited: money(funded.get(b.id) ?? 0), campaigns: nCamps.get(b.id) ?? 0,
      }));
      return { brands, count: brands.length };
    },
  },

  {
    name: "admin_list_payouts",
    title: "List payouts",
    description: "Payout records across clippers: who, campaign, cycle, amount, method, and status. Payout addresses are masked.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["pending", "paid"] },
        limit: { type: "integer", minimum: 1, maximum: 500, default: 100 },
      },
      additionalProperties: false,
    },
    async run(args, ctx) {
      const status = enumArg(args.status, ["pending", "paid"] as const, "status");
      let q = ctx.db.from("payouts")
        .select("user_id, estimated_amount, final_amount, status, method, address, total_views, total_clips, created_at, profiles(display_name, email), payout_cycles!inner(cycle_number, period_start, period_end, status, campaigns!inner(slug, name))")
        .order("created_at", { ascending: false });
      if (status) q = q.eq("status", status);
      const { data, error } = await q.limit(limitArg(args.limit, 100, 500));
      check(error, "payouts");
      const payouts = (data ?? []).map((r: any) => {
        const c = one(r.payout_cycles);
        const p = one(r.profiles);
        return {
          clipper: { id: r.user_id, name: p?.display_name ?? null, email: p?.email ?? null },
          campaign: { slug: c.campaigns.slug, name: c.campaigns.name }, cycle: c.cycle_number,
          periodStart: c.period_start, periodEnd: c.period_end, cycleStatus: c.status,
          estimatedAmount: num(r.estimated_amount), finalAmount: r.final_amount != null ? num(r.final_amount) : null,
          status: r.status, method: r.method, addressMasked: mask(r.address),
          totalViews: num(r.total_views), totalClips: num(r.total_clips),
        };
      });
      return { payouts, count: payouts.length };
    },
  },

  {
    name: "admin_list_brand_requests",
    title: "Brand access requests",
    description: "Requests from companies asking for brand (client) access, with company, contact, budget and message.",
    inputSchema: {
      type: "object",
      properties: { status: { type: "string", enum: ["pending", "approved", "rejected"], default: "pending" } },
      additionalProperties: false,
    },
    async run(args, ctx) {
      const status = enumArg(args.status ?? "pending", ["pending", "approved", "rejected"] as const, "status");
      const { data, error } = await ctx.db.from("brand_requests")
        .select("id, company_name, contact_name, email, website, budget_range, message, status, created_at, reviewed_at")
        .eq("status", status!).order("created_at", { ascending: false }).limit(200);
      check(error, "brand requests");
      const requests = (data ?? []).map((r: any) => ({
        id: r.id, company: r.company_name, contact: r.contact_name, email: r.email, website: r.website,
        budget: r.budget_range, message: r.message, status: r.status, createdAt: r.created_at, reviewedAt: r.reviewed_at,
      }));
      return { requests, count: requests.length };
    },
  },

  {
    name: "admin_get_activity_log",
    title: "Admin activity log",
    description: "Recent admin decisions (approvals, rejections, payouts marked paid, suspensions) from the audit log.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", description: "Filter by action, e.g. clip.approve, payout.mark_paid." },
        limit: { type: "integer", minimum: 1, maximum: 500, default: 50 },
      },
      additionalProperties: false,
    },
    async run(args, ctx) {
      let q = ctx.db.from("admin_audit_log").select("created_at, actor, action, target_type, target_id, summary")
        .order("created_at", { ascending: false });
      if (typeof args.action === "string" && /^[a-z_.]+$/.test(args.action)) q = q.eq("action", args.action);
      const { data, error } = await q.limit(limitArg(args.limit, 50, 500));
      check(error, "activity log");
      const entries = (data ?? []).map((r: any) => ({
        at: r.created_at, actor: r.actor, action: r.action, target: `${r.target_type}:${r.target_id}`, summary: r.summary,
      }));
      return { entries, count: entries.length };
    },
  },

  {
    name: "admin_get_reel_ranking",
    title: "Reel ranking for a randomiser campaign",
    description:
      "For one randomiser campaign: its reels (Drive links) ranked by total views of their approved clips, and the approved clips that came from a reel ranked by views, with clipper and post link.",
    inputSchema: {
      type: "object",
      properties: {
        campaign_slug: { type: "string" },
        limit: { type: "integer", minimum: 1, maximum: 500, default: 100 },
      },
      required: ["campaign_slug"],
      additionalProperties: false,
    },
    async run(args, ctx) {
      if (typeof args.campaign_slug !== "string" || !args.campaign_slug.trim()) throw new ToolInputError("campaign_slug is required");
      const { data: c, error } = await ctx.db
        .from("campaigns").select("id, slug, name, randomiser_enabled").eq("slug", args.campaign_slug.trim()).maybeSingle();
      check(error, "campaign");
      if (!c) throw new ToolInputError(`No campaign "${args.campaign_slug}".`);
      const limit = limitArg(args.limit, 100, 500);
      const { reels, clips } = await loadReelRanking(ctx.db, (c as any).id);
      return {
        campaign: { slug: (c as any).slug, name: (c as any).name, randomiser: Boolean((c as any).randomiser_enabled) },
        reels: reels.slice(0, limit),
        clips: clips.slice(0, limit),
        reelCount: reels.length,
        clipCount: clips.length,
      };
    },
  },
];
