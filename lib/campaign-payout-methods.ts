/**
 * The payout methods a campaign pays clippers with. A brand can offer
 * several (campaigns.payout_methods, migration 035); the old single
 * campaigns.payout_method column is kept as the first one so rows and code
 * from before 035 still read correctly.
 *
 * Plain module: used by the row mappers, the brand actions and the UI.
 */
import { PAYOUT_METHOD_LABELS, type PayoutMethod } from "./types.ts";

/** Every method, in the order the forms show them. */
export const PAYOUT_METHODS: PayoutMethod[] = ["paypal", "usdt_eth", "usdc_eth", "upi"];

/** Pre-selected on a new campaign. */
/** New campaigns start with every method: Wondeed pays each clipper by their
 *  own default method, so all of them are true for any campaign. */
export const DEFAULT_PAYOUT_METHODS: PayoutMethod[] = PAYOUT_METHODS;

/** Validate a brand's selection (it arrives through a server action, so
 *  untrusted): known methods only, at least one, no duplicates. */
export function cleanPayoutMethods(input: unknown): PayoutMethod[] {
  if (!Array.isArray(input) || input.length === 0)
    throw new Error("Pick at least one payout method.");
  const unknownMethod = input.find((m) => !PAYOUT_METHODS.includes(m));
  if (unknownMethod !== undefined) throw new Error(`Unknown payout method: ${String(unknownMethod)}`);
  return PAYOUT_METHODS.filter((m) => input.includes(m));
}

/** The campaign columns for a validated selection. payout_method keeps the
 *  first one so code and rows from before migration 035 still read right. */
export function payoutMethodColumns(methods: PayoutMethod[]): {
  payout_method: PayoutMethod;
  payout_methods: PayoutMethod[];
} {
  return { payout_method: methods[0], payout_methods: methods };
}

/** A campaign row's methods, falling back to the single column before 035. */
export function payoutMethodsOf(row: { payout_methods?: PayoutMethod[] | null; payout_method: PayoutMethod }): PayoutMethod[] {
  return row.payout_methods?.length ? row.payout_methods : [row.payout_method];
}

export function formatPayoutMethods(methods: readonly PayoutMethod[]): string {
  return methods.map((m) => PAYOUT_METHOD_LABELS[m] ?? m).join(", ");
}
