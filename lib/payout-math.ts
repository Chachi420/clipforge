/**
 * Money constants shared by payout requests and the places that estimate
 * earnings. No I/O, no framework imports.
 */

/** Smallest total a clipper can request. */
export const MIN_PAYOUT_USD = 10;

/** How soon a request is paid: what every page promises. */
export const PAYOUT_WITHIN_HOURS = 24;

/** Platform fee when a campaign has none of its own (campaigns.platform_take_rate). */
export const PLATFORM_TAKE_RATE = 0.2;

/** What decides whether a clipper can request now. Null means a lookup failed. */
export interface PayoutState {
  available: number | null;
  /** Total already requested and not yet paid. */
  requested: number | null;
  hasMethod: boolean | null;
}

export type PayoutStep = "waiting" | "unknown" | "no-method" | "below-minimum" | "ready";

/**
 * The one thing the payout box should say: one request at a time, at or above
 * the minimum, with somewhere to send it. A failed lookup must never read as
 * "$0" or "no payout method". Discord words its own hint
 * (lib/discord/payout-hint.ts): there the minimum comes before the method.
 */
export function payoutStep(s: PayoutState): PayoutStep {
  if (s.requested) return "waiting";
  if (s.requested === null || s.available === null || s.hasMethod === null) return "unknown";
  if (!s.hasMethod) return "no-method";
  return s.available >= MIN_PAYOUT_USD ? "ready" : "below-minimum";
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
