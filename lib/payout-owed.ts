/**
 * Reads everything needed to price what one clipper is owed right now. Takes
 * the service-role client: campaign terms and snapshots span tables the
 * clipper's own session cannot read in full.
 */
import {
  loadPeriodViews,
  readAllById,
  readInChunks,
  type SnapshotPageReader,
  type SnapshotRow,
} from "./payout-views.ts";
import { computeRequest, type CampaignTerms, type Owed, type OwedClip } from "./payout-request.ts";
import { PLATFORM_TAKE_RATE } from "./payout-math.ts";

// An ended campaign pays views up to the day it ended. The scan that runs out
// its last day stores its readings seconds after ending it.
const END_GRACE_MS = 15 * 60 * 1000;

function check<T>(what: string, res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(`${what} fetch failed: ${res.error.message}`);
  return (res.data ?? []) as T;
}

export async function loadOwed(db: { from: (table: string) => any }, userId: string): Promise<Owed> {
  const clips = await readAllById<any>(async (afterId, limit) => {
    let query = db
      .from("clips")
      .select("id, campaign_id, bounty_id, posted_at, submitted_at, freshness_enforced, paid_views")
      .eq("user_id", userId)
      .eq("tracking_status", "tracking")
      .order("id")
      .limit(limit);
    if (afterId) query = query.gt("id", afterId);
    return check<any[]>("clips", await query);
  });
  if (clips.length === 0) return { total: 0, lines: [], clips: [] };

  const campaignIds = [...new Set(clips.map((c) => c.campaign_id as string))];
  const inCampaigns = (table: string, columns: string, key = "campaign_id") =>
    readInChunks<any>(campaignIds, async (chunk, from, to) =>
      check<any[]>(table, await db.from(table).select(columns).in(key, chunk).order("id").range(from, to))
    );
  const [campaigns, bounties, tiers] = await Promise.all([
    inCampaigns(
      "campaigns",
      "id, status, ended_at, rate_per_100k, platform_take_rate, min_views_per_post, min_views_total",
      "id"
    ),
    inCampaigns("bounties", "id, campaign_id, rate_per_100k"),
    inCampaigns("campaign_rate_tiers", "id, campaign_id, min_followers, multiplier"),
  ]);
  const accounts = check<any[]>(
    "social accounts",
    await db.from("social_accounts").select("follower_count").eq("user_id", userId).eq("verified", true)
  );
  const followers = Math.max(0, ...accounts.map((a) => Number(a.follower_count ?? 0)));

  const readSnapshots: SnapshotPageReader = async (clipIds, from, to) =>
    check<SnapshotRow[]>(
      "snapshots",
      await db
        .from("clip_metric_snapshots")
        .select("id, clip_id, views, scanned_at")
        .in("clip_id", clipIds)
        .order("scanned_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to)
    );

  const terms = new Map<string, CampaignTerms>();
  const priced: OwedClip[] = [];
  for (const campaign of campaigns) {
    let asOf: string | null = null;
    if (campaign.status !== "active") {
      // Stopped with no recorded end date (before migration 032): held until
      // an admin sets one, so views gathered afterwards are never paid.
      if (!campaign.ended_at) continue;
      asOf = new Date(Date.parse(campaign.ended_at) + END_GRACE_MS).toISOString();
    }
    const tier = tiers
      .filter((t) => t.campaign_id === campaign.id && followers >= Number(t.min_followers))
      .sort((a, b) => Number(b.min_followers) - Number(a.min_followers))[0];
    terms.set(campaign.id, {
      rate: Number(campaign.rate_per_100k ?? 0),
      takeRate: Math.min(0.99, Math.max(0, Number(campaign.platform_take_rate ?? PLATFORM_TAKE_RATE))),
      minViewsPerPost: Number(campaign.min_views_per_post ?? 0),
      minViewsTotal: Number(campaign.min_views_total ?? 0),
      multiplier: followers > 0 && tier ? Number(tier.multiplier) : 1,
      bountyRates: new Map(
        bounties
          .filter((b) => b.campaign_id === campaign.id && Number(b.rate_per_100k ?? 0) > 0)
          .map((b) => [b.id as string, Number(b.rate_per_100k)])
      ),
    });

    const own = clips.filter((c) => c.campaign_id === campaign.id);
    const paidViews = (c: any): number | null => (c.paid_views === null ? null : Number(c.paid_views));
    const views = await loadPeriodViews(
      readSnapshots,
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
        campaignId: campaign.id,
        bountyId: c.bounty_id ?? null,
        now: v.now,
        prev: v.prev,
        paidViews: paidViews(c),
      });
    }
  }
  return computeRequest(priced, terms);
}
