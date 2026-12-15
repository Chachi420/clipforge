/**
 * Campaign numbers for the admin panel: views, active clippers, what the
 * campaign owes. Plain module (no "use server", no framework imports) so
 * tests/ can load it. The SQL is supabase/migrations/038_admin_stats.sql.
 */
import { brandCost, roundCents, takeRateOf } from "./payout-math.ts";

/** One row of admin_campaign_stats(). Numbers can arrive as strings (bigint). */
export type StatsRow = {
  campaign_id: string;
  clip_count: number | string | null;
  clippers: number | string | null;
  tracked_clippers: number | string | null;
  tracked_views: number | string | null;
  committed: number | string | null;
};

export interface CampaignAdminStats {
  /** Clips submitted, any status. */
  clipCount: number;
  /** People who submitted at least one clip. */
  clippers: number;
  /** Of those, people with at least one approved clip. */
  trackedClippers: number;
  /** Latest views on approved clips, added up. */
  trackedViews: number;
  /** Owed to clippers: recorded payouts plus earnings nobody has requested yet. */
  clipperPayout: number;
  /** What the brand pays for that: clipper payout plus the platform fee. */
  brandCost: number;
}

export const EMPTY_STATS: CampaignAdminStats = {
  clipCount: 0,
  clippers: 0,
  trackedClippers: 0,
  trackedViews: 0,
  clipperPayout: 0,
  brandCost: 0,
};

const n = (v: number | string | null | undefined) => Number(v ?? 0) || 0;

export function toCampaignStats(
  row: StatsRow | undefined,
  takeRate: number | null | undefined
): CampaignAdminStats {
  if (!row) return EMPTY_STATS;
  const committed = n(row.committed);
  return {
    clipCount: n(row.clip_count),
    clippers: n(row.clippers),
    trackedClippers: n(row.tracked_clippers),
    trackedViews: n(row.tracked_views),
    clipperPayout: roundCents(committed),
    // Same rule as lib/brand-spend.ts: the fee is priced on the exact amount.
    brandCost: brandCost(committed, takeRate),
  };
}

/**
 * Rough payout from views alone: views / 100k x the campaign rate. The brand
 * pays that; clippers get it minus the platform fee (lib/payout-request.ts).
 * It ignores what changes the real figure per clip: minimum views, follower
 * tier multipliers, bounty rates, and views a clip had before it was submitted
 * (never paid). So it is a guide, not the amount a payout will be.
 */
export function estimateFromViews(
  views: number,
  ratePer100k: number,
  takeRate: number | null | undefined
): { brand: number; clippers: number } {
  const brand = roundCents((Math.max(0, views) / 100_000) * Math.max(0, ratePer100k));
  return { brand, clippers: roundCents(brand * (1 - takeRateOf(takeRate))) };
}

export type BudgetHealth = "ok" | "warn" | "over";

/** Share of the budget cap from which a campaign counts as nearly spent. */
export const BUDGET_WARN_AT = 0.9;

/**
 * How the campaign's cost compares with its budget cap, for the badge on the
 * campaign page: "over" at or past the cap (when the daily limit check pauses
 * it), "warn" from BUDGET_WARN_AT of it. No cap means nothing to compare.
 */
export function budgetHealth(cost: number, cap: number | null | undefined): BudgetHealth {
  if (cap == null || !(cap > 0)) return "ok";
  if (cost >= cap) return "over";
  return cost >= cap * BUDGET_WARN_AT ? "warn" : "ok";
}
