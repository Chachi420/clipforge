/**
 * Money constants shared by payout requests and the places that estimate
 * earnings. No I/O, no framework imports.
 */

/** Smallest total a clipper can request. */
export const MIN_PAYOUT_USD = 10;

/** Platform fee when a campaign has none of its own (campaigns.platform_take_rate). */
export const PLATFORM_TAKE_RATE = 0.2;

/** Rounds to whole cents. */
export function roundCents(n: number): number {
  return Math.round(n * 100) / 100;
}
