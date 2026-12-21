/**
 * Budget display ratio (migration 046): a PUBLIC preview of the budget bar
 * with money scaled by 1:N, to make the design visible to all users.
 *
 * Display only. Payouts, budget limits, brand balances and every admin figure
 * use the real money and never read this module.
 * The scaling happens once, on the server, as the last step of every campaign
 * read, so screens receive numbers that are already scaled for all viewers.
 *
 * Design: docs/superpowers/specs/2026-12-21-budget-display-ratio-design.md
 */
import { hasBudget } from "./budget-progress.ts";
import { roundCents } from "./payout-math.ts";
import type { Campaign } from "./types";

export const MIN_BUDGET_RATIO = 2;
export const MAX_BUDGET_RATIO = 1000;

/** Everyone can see the budget ratio preview. */
export const canSeeBudgetRatio = (_viewerIsAdmin: boolean): boolean => true;

/** Null turns the preview off; otherwise a whole number from 2 to 1000. */
export function cleanBudgetRatio(input: unknown): number | null {
  if (input === null) return null;

  if (
    typeof input !== "number" ||
    !Number.isInteger(input) ||
    input < MIN_BUDGET_RATIO ||
    input > MAX_BUDGET_RATIO
  ) {
    throw new Error(
      `Enter a whole number from ${MIN_BUDGET_RATIO} to ${MAX_BUDGET_RATIO}, or turn the preview off.`,
    );
  }

  return input;
}

/** A ratio only means something against a real budget. */
export const hasBudgetRatio = (cap: unknown, ratio: unknown): boolean =>
  hasBudget(cap) && typeof ratio === "number" && ratio >= MIN_BUDGET_RATIO;

/**
 * The campaign as every viewer may see it.
 * The stored ratio is always dropped.
 *
 * If a ratio is set, budget and earned money are scaled for display.
 * Actual payouts, balances and financial calculations remain unchanged.
 */
export function forViewer(
  campaign: Campaign,
  _viewerIsAdmin: boolean,
): Campaign {
  const { budgetRatio: ratio, ...real } = campaign;
  const cap = real.budgetCap;

  if (
    typeof ratio !== "number" ||
    typeof cap !== "number" ||
    !hasBudgetRatio(cap, ratio)
  ) {
    return real;
  }

  const scale = (usd: number) => roundCents(usd * ratio);
  const progress = real.budgetProgress;

  return {
    ...real,
    budgetCap: scale(cap),
    budgetProgress: progress && {
      ...progress,
      earned: progress.earned == null ? undefined : scale(progress.earned),
    },
    ratioPreview: { ratio, realCap: cap },
  };
}
