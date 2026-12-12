/**
 * The payout methods a campaign pays clippers with. A brand can offer
 * several (campaigns.payout_methods, migration 035); the old single
 * campaigns.payout_method column is kept as the first one so rows and code
 * from before 035 still read correctly.
 *
 * PayPal is no longer offered. The database enum still has it, so a stored
 * "paypal" is dropped when read.
 *
 * Plain module: used by the row mappers, the brand actions and the UI.
 */
import { PAYOUT_METHOD_LABELS, type PayoutMethod } from "./types.ts";

/** Every method Wondeed pays with, in the order the forms show them. */
export const PAYOUT_METHODS: PayoutMethod[] = ["upi", "usdt_eth", "usdc_eth"];

export function isPayoutMethod(value: unknown): value is PayoutMethod {
  return PAYOUT_METHODS.includes(value as PayoutMethod);
}

/** Validate a brand's selection: known methods only, at least one, no duplicates. */
export function cleanPayoutMethods(input: readonly PayoutMethod[]): PayoutMethod[] {
  if (!Array.isArray(input) || input.length === 0)
    throw new Error("Pick at least one payout method.");
  const unknown = input.find((m) => !isPayoutMethod(m));
  if (unknown !== undefined) throw new Error(`Unknown payout method: ${String(unknown)}`);
  return PAYOUT_METHODS.filter((m) => input.includes(m));
}

/** A campaign row's methods: the array column, else the single column from
 *  before 035. A campaign left with nothing (it only had PayPal) offers all. */
export function payoutMethodsOf(row: { payout_methods?: string[] | null; payout_method: string }): PayoutMethod[] {
  const stored = row.payout_methods?.length ? row.payout_methods : [row.payout_method];
  const methods = stored.filter(isPayoutMethod);
  return methods.length > 0 ? methods : [...PAYOUT_METHODS];
}

export function formatPayoutMethods(methods: readonly PayoutMethod[]): string {
  return methods.map((m) => PAYOUT_METHOD_LABELS[m] ?? m).join(", ");
}
