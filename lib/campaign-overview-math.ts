/**
 * Pure math behind the campaign overlay's payout numbers. Kept free of
 * framework imports so tests/ can load it with Node's test runner.
 */
import { roundCents } from "./payout-math.ts";

/** The payouts columns the overlay reads (service-role query). */
export type PayoutRow = {
  user_id: string;
  status: string;
  estimated_amount: number | string | null;
  final_amount: number | string | null;
  total_views: number | string | null;
};

/** Anonymous leaderboard entry — never carries who the clipper is. */
export type TopEarner = { rank: number; views: number; amount: number };

export type CampaignOverview = {
  clipCount: number;
  totalViews: number;
  paidOut: number;
  /** Everything clippers have earned so far, paid or still pending. */
  totalEarned: number;
  topEarners: TopEarner[];
};

const num = (v: number | string | null) => Number(v ?? 0) || 0;

/** Same rule as lib/admin-export.ts: final amount once set, else the estimate. */
const amountOf = (r: PayoutRow) => num(r.final_amount ?? r.estimated_amount);

// Only the single top earner is shown (owner's call, 22 Dec 2026).
const TOP_EARNERS = 1;

/** Earned from views but not requested yet, per clipper (lib/payout-owed.ts). */
export type Unrequested = Map<string, { amount: number; views: number }>;

/** Top earners rank by estimated earned, the admin Clippers table's number:
 *  requested or paid, plus earned but not requested yet. */
export function summarisePayouts(
  rows: PayoutRow[],
  unrequested: Unrequested = new Map()
): { paidOut: number; totalEarned: number; topEarners: TopEarner[] } {
  let paidOut = 0;
  let totalEarned = 0;
  const byUser = new Map<string, { amount: number; views: number }>();
  for (const r of rows) {
    const amount = amountOf(r);
    totalEarned += amount;
    if (r.status === "paid") paidOut += amount;
    const prev = byUser.get(r.user_id) ?? { amount: 0, views: 0 };
    byUser.set(r.user_id, { amount: prev.amount + amount, views: prev.views + num(r.total_views) });
  }
  for (const [userId, u] of unrequested) {
    const prev = byUser.get(userId) ?? { amount: 0, views: 0 };
    byUser.set(userId, { amount: prev.amount + u.amount, views: prev.views + u.views });
  }
  const topEarners = [...byUser.values()]
    .filter((u) => u.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, TOP_EARNERS)
    .map((u, i) => ({ rank: i + 1, views: u.views, amount: roundCents(u.amount) }));
  return { paidOut: roundCents(paidOut), totalEarned: roundCents(totalEarned), topEarners };
}

/** 0 days left means ended: the same rule as isEnded in components/campaign-meta.tsx. */
export const hasEnded = (daysLeft: number | null | undefined): boolean => Number(daysLeft ?? 0) <= 0;

/** The top earner is a final result: shown only once the campaign has ended. */
export function topEarnersFor(daysLeft: number | null | undefined, top: TopEarner[]): TopEarner[] {
  return hasEnded(daysLeft) ? top : [];
}

/**
 * Paid-out bar for the overlay: measured against the budget cap when the
 * brand set one, else against everything clippers have earned so far.
 * "Fully paid" needs real money paid — never for $0 of $0.
 */
export function paidProgress(
  stats: Pick<CampaignOverview, "paidOut" | "totalEarned">,
  budgetCap: number | null | undefined
): { target: number; pct: number; fullyPaid: boolean } {
  const target = budgetCap != null && budgetCap > 0 ? budgetCap : stats.totalEarned;
  const pct = target > 0 ? Math.min(100, Math.max(0, (stats.paidOut / target) * 100)) : 0;
  return { target, pct, fullyPaid: stats.paidOut > 0 && stats.paidOut >= target };
}
