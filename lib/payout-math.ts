/**
 * Money constants shared by payout requests and the places that estimate
 * earnings. No I/O, no framework imports.
 */

/** Smallest total a clipper can request. */
export const MIN_PAYOUT_USD = 10;

/** Platform fee when a campaign has none of its own (campaigns.platform_take_rate). */
export const PLATFORM_TAKE_RATE = 0.2;

/** What decides whether a clipper can request now. */
export interface PayoutState {
  /** Null when the amount could not be worked out. */
  available: number | null;
  /** Total already requested and not yet paid. */
  requested: number;
  hasMethod: boolean;
}

/** One request at a time, at or above the minimum, with somewhere to send it. */
export function canRequestPayout({ available, requested, hasMethod }: PayoutState): boolean {
  return requested === 0 && hasMethod && available !== null && available >= MIN_PAYOUT_USD;
}

/** A campaign's fee as a usable fraction: its own if set, else the default, never 100%. */
export function takeRateOf(campaignRate: number | null | undefined): number {
  return Math.min(0.99, Math.max(0, Number(campaignRate ?? PLATFORM_TAKE_RATE)));
}

/**
 * What the brand pays for a clipper total: clippers get the rate minus the fee,
 * so the brand's cost is that total plus the fee. Budget caps and brand funds
 * are compared with this (rule decided 2026-12-12, #25: a cap includes the fee).
 */
export function brandCost(clipperTotal: number, campaignRate: number | null | undefined): number {
  return roundCents(clipperTotal / (1 - takeRateOf(campaignRate)));
}

/** Rounds to whole cents. */
export function roundCents(n: number): number {
  return Math.round(n * 100) / 100;
}
