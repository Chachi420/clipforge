/**
 * The campaign budget bar (migration 045): what clippers have earned so far
 * against the budget cap. Display only; no payout or limit reads it. "Earned"
 * is campaign_committed (033), the same total the budget check pauses on.
 * Design: docs/superpowers/specs/2026-12-21-budget-progress-bar-design.md
 */
import { roundCents } from "./payout-math.ts";
import type { Campaign } from "./types";

type Rpc = { rpc: (fn: string, args: any) => PromiseLike<{ data: any; error: { message: string } | null }> };

/** True for a real budget cap, whether typed text, a number or empty. */
export const hasBudget = (cap: unknown): boolean => Number(cap) > 0;

/** The one rule for the brand's switch: on only when there is a budget to measure against. */
export const wantsBudgetProgress = (show: unknown, cap: unknown): boolean => show === true && hasBudget(cap);

/** Whole percent, rounded down (100 only when used up), at least 1 once anything is earned. */
export function budgetPct(earned: number, cap: number): number {
  if (!(earned > 0) || !(cap > 0)) return 0;
  return Math.min(100, Math.max(1, Math.floor((earned / cap) * 100)));
}

/** Adds budgetProgress to the campaigns that show it, with one query for the
 *  whole list and none when no campaign uses it. A failed read shows no bar. */
export async function withBudgetProgress(getDb: () => Rpc | null | Promise<Rpc | null>, campaigns: Campaign[]): Promise<Campaign[]> {
  const ids = campaigns
    .filter((c) => wantsBudgetProgress(c.showBudgetProgress, c.budgetCap) && c.daysLeft > 0)
    .map((c) => c.id);
  if (ids.length === 0) return campaigns;
  try {
    const db = await getDb();
    if (!db) return campaigns;
    const { data, error } = await db.rpc("campaigns_earned", { p_campaigns: ids });
    if (error) throw new Error(error.message);
    const earnedById = new Map<string, number>(
      (data ?? []).map((r: any) => [r.campaign_id, roundCents(Number(r.earned ?? 0))])
    );
    return campaigns.map((c) => {
      const earned = earnedById.get(c.id);
      if (earned === undefined) return c;
      // Views gained between two checks can push spend past the cap; clippers
      // see the budget as fully used, never more. Admin screens show the real total.
      return { ...c, budgetProgress: { earned: Math.min(earned, c.budgetCap!), pct: budgetPct(earned, c.budgetCap!) } };
    });
  } catch (e) {
    console.error("[budget-progress] read failed:", e instanceof Error ? e.message : e);
    return campaigns;
  }
}
