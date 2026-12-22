/**
 * Reads everything needed to price what is owed right now: to one clipper (a
 * payout request) or on one campaign (budget and balance limits). Takes
 * the service-role client: campaign terms and snapshots span tables the
 * clipper's own session cannot read in full.
 */
import {
  loadPeriodViews,
  readAllById,
  readInChunks,
  type ViewBounds,
  type ViewBoundsReader,
} from "./payout-views.ts";
import { computeRequest, type CampaignTerms, type Owed, type OwedClip } from "./payout-request.ts";
import { roundCents } from "./payout-math.ts";
import { usableCap } from "./view-cap.ts";

// An ended campaign pays views up to the day it ended. The scan that runs out
// its last day stores its readings seconds after ending it.
const END_GRACE_MS = 15 * 60 * 1000;

function check<T>(what: string, res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(`${what} fetch failed: ${res.error.message}`);
  return (res.data ?? []) as T;
}

type Db = { from: (table: string) => any; rpc: (name: string, args: object) => any };

const NOTHING: Owed = { total: 0, lines: [], clips: [], held: [], counted: {}, capped: {} };

/** Tracking clips matching one column (or all of them), each priced for its own clipper. */
async function priceClips(
  db: Db,
  match: { column: "user_id" | "campaign_id"; value: string } | null
): Promise<Map<string, Owed>> {
  const clips = await readAllById<any>(async (afterId, limit) => {
    let query = db
      .from("clips")
      .select("id, user_id, campaign_id, bounty_id, platform, account_handle, posted_at, submitted_at, freshness_enforced, paid_views, cap_kept_views")
      .eq("tracking_status", "tracking");
    if (match) query = query.eq(match.column, match.value);
    if (afterId) query = query.gt("id", afterId);
    return check<any[]>("clips", await query.order("id").limit(limit));
  });
  const byUser = new Map<string, Owed>();
  if (clips.length === 0) return byUser;

  const campaignIds = [...new Set(clips.map((c) => c.campaign_id as string))];
  const userIds = [...new Set(clips.map((c) => c.user_id as string))];
  const rowsFor = (ids: string[], table: string, columns: string, key: string) =>
    readInChunks<any>(ids, async (chunk, from, to) =>
      check<any[]>(table, await db.from(table).select(columns).in(key, chunk).order("id").range(from, to))
    );
  const [campaigns, bounties, tiers, accounts] = await Promise.all([
    rowsFor(
      campaignIds,
      "campaigns",
      "id, status, ended_at, rate_per_100k, min_views_per_post, min_views_total, max_paid_views_per_clip",
      "id"
    ),
    rowsFor(campaignIds, "bounties", "id, campaign_id, rate_per_100k", "campaign_id"),
    rowsFor(campaignIds, "campaign_rate_tiers", "id, campaign_id, min_followers, multiplier", "campaign_id"),
    rowsFor(userIds, "social_accounts", "id, user_id, platform, handle, follower_count, verified", "user_id"),
  ]);

  const readBounds: ViewBoundsReader = async (clipIds, asOf) =>
    check<ViewBounds[]>("snapshots", await db.rpc("clip_view_bounds", { p_clips: clipIds, p_as_of: asOf }));

  // Follower bonuses are for pages the clipper proved they own. Clips approved
  // with no page name are from before one was required, when every clip had to
  // come from a verified account, so they keep theirs.
  const pageKey = (userId: string, platform: string, handle: string) => `${userId}:${platform}:${handle.toLowerCase()}`;
  const ownedPages = new Set(
    accounts.filter((a) => a.verified).map((a) => pageKey(a.user_id, a.platform, a.handle))
  );

  // Views per campaign, because an ended one stops counting at its end date.
  const priced: (OwedClip & { userId: string })[] = [];
  const payable: any[] = [];
  for (const campaign of campaigns) {
    let asOf: string | null = null;
    if (campaign.status !== "active") {
      // Stopped with no recorded end date (before migration 032): held until
      // an admin sets one, so views gathered afterwards are never paid.
      if (!campaign.ended_at) continue;
      asOf = new Date(Date.parse(campaign.ended_at) + END_GRACE_MS).toISOString();
    }
    payable.push(campaign);
    const own = clips.filter((c) => c.campaign_id === campaign.id);
    const paidViews = (c: any): number | null => (c.paid_views === null ? null : Number(c.paid_views));
    const views = await loadPeriodViews(
      readBounds,
      own.map((c) => ({
        id: c.id,
        postedAt: c.posted_at ?? null,
        freshnessEnforced: c.freshness_enforced === true,
        submittedAt: c.submitted_at ?? "",
        paidViews: paidViews(c),
      })),
      asOf
    );
    for (const c of own) {
      const v = views.get(c.id)!;
      priced.push({
        id: c.id,
        userId: c.user_id,
        campaignId: campaign.id,
        bountyId: c.bounty_id ?? null,
        earnsBonus: !c.account_handle || ownedPages.has(pageKey(c.user_id, c.platform, c.account_handle)),
        now: v.now,
        prev: v.prev,
        paidViews: paidViews(c),
        keptViews: Number(c.cap_kept_views ?? 0),
      });
    }
  }

  for (const userId of userIds) {
    const followers = Math.max(
      0,
      ...accounts.filter((a) => a.user_id === userId && a.verified).map((a) => Number(a.follower_count ?? 0))
    );
    const terms = new Map<string, CampaignTerms>();
    for (const campaign of payable) {
      const tier = tiers
        .filter((t) => t.campaign_id === campaign.id && followers >= Number(t.min_followers))
        .sort((a, b) => Number(b.min_followers) - Number(a.min_followers))[0];
      terms.set(campaign.id, {
        rate: Number(campaign.rate_per_100k ?? 0),
        minViewsPerPost: Number(campaign.min_views_per_post ?? 0),
        minViewsTotal: Number(campaign.min_views_total ?? 0),
        maxViewsPerClip: usableCap(campaign.max_paid_views_per_clip),
        multiplier: followers > 0 && tier ? Number(tier.multiplier) : 1,
        bountyRates: new Map(
          bounties
            .filter((b) => b.campaign_id === campaign.id && Number(b.rate_per_100k ?? 0) > 0)
            .map((b) => [b.id as string, Number(b.rate_per_100k)])
        ),
      });
    }
    byUser.set(userId, computeRequest(priced.filter((c) => c.userId === userId), terms));
  }
  return byUser;
}

/** What one clipper can request now. */
export async function loadOwed(db: Db, userId: string): Promise<Owed> {
  return (await priceClips(db, { column: "user_id", value: userId })).get(userId) ?? NOTHING;
}

/** What a campaign owes its clippers that none of them has requested yet. */
export async function loadCampaignUnpaid(db: Db, campaignId: string): Promise<number> {
  const owed = await priceClips(db, { column: "campaign_id", value: campaignId });
  return roundCents([...owed.values()].reduce((sum, o) => sum + o.total, 0));
}

/** The same, per clipper: amount and views not requested yet (top earners). */
export async function loadCampaignUnpaidByClipper(db: Db, campaignId: string): Promise<Map<string, { amount: number; views: number }>> {
  const owed = await priceClips(db, { column: "campaign_id", value: campaignId });
  return new Map(
    [...owed].map(([userId, o]) => [userId, { amount: o.total, views: o.lines.reduce((sum, l) => sum + l.views, 0) }])
  );
}

/**
 * What every clipper can request now, priced in one pass (the admin Clippers
 * list). Each clipper's amount is the same as loadOwed gives their dashboard.
 * ponytail: prices the whole platform on each admin page load; if that gets
 * slow, store each clipper's amount in the daily scan and read that instead.
 */
export async function loadOwedByClipper(db: Db): Promise<Map<string, Owed>> {
  return priceClips(db, null);
}
