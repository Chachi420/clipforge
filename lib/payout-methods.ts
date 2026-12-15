/**
 * Where a clipper's payout is sent: their default payout method, else the
 * newest one. And what may be saved as one.
 */
import type { PayoutMethod } from "./types.ts";

export interface PayoutTarget {
  id: string;
  method: string;
  address: string;
}

/** The order that decides it: the first row is where the money goes. Every
 *  read of payment_methods that shows or uses the destination goes through it. */
export const inPayoutOrder = (query: any) =>
  query
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });

/** Null when nothing is saved. Reads one row however many there are. */
export async function loadPayoutTarget(
  db: { from: (table: string) => any },
  userId: string
): Promise<PayoutTarget | null> {
  const { data, error } = await inPayoutOrder(
    db.from("payment_methods").select("id, type, identifier").eq("user_id", userId)
  ).limit(1);
  if (error) throw new Error(`payment methods fetch failed: ${error.message}`);
  const [first] = data ?? [];
  return first ? { id: first.id, method: first.type, address: first.identifier } : null;
}

const ETHEREUM = { test: /^0x[0-9a-fA-F]{40}$/, error: "Enter a valid Ethereum address (0x followed by 40 characters)." };
const ADDRESS_RULES: Record<PayoutMethod, { test: RegExp; error: string }> = {
  // A UPI ID has no dot after the @. One that does is an email.
  upi: { test: /^[\w.-]+@[A-Za-z][A-Za-z0-9]*$/, error: "Enter a valid UPI ID, like name@okbank. For an email address, choose PayPal." },
  paypal: { test: /^[\w.%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/, error: "Enter a valid PayPal email." },
  usdt_eth: ETHEREUM,
  usdc_eth: ETHEREUM,
};
const MAX_ADDRESS = 254;

/** The address to save. Payouts go to this exact text, so typos and
 *  wrong-chain addresses stop here. Migration 039 enforces the same patterns. Both values come from a browser or Discord. */
export function cleanPayoutAddress(type: unknown, identifier: unknown): string {
  if (typeof type !== "string" || !Object.hasOwn(ADDRESS_RULES, type)) throw new Error("Choose a payout method.");
  const address = typeof identifier === "string" ? identifier.trim() : "";
  if (!address) throw new Error("Enter where we should send your money.");
  const { test, error } = ADDRESS_RULES[type as PayoutMethod];
  if (address.length > MAX_ADDRESS || !test.test(address)) throw new Error(error);
  return address;
}

/** A payout address as the website shows it: enough to recognise, not to copy. */
export function maskIdentifier(id: string): string {
  if (!id) return "";
  if (id.includes("@")) {
    const [u, d] = id.split("@");
    return `${u.slice(0, 2)}***@${d}`;
  }
  return `${id.slice(0, 6)}…${id.slice(-4)}`;
}
