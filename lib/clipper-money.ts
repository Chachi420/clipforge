/**
 * A clipper's money as the dashboard shows it, read at most once per request
 * however many parts of the page ask. The sums live in payout-request.ts and
 * payout-math.ts; this file only reads.
 */
import { cache } from "react";
import { getSessionUser } from "./auth";
import { isLive, readPayoutMethods } from "./db";
import { maskIdentifier } from "./payout-methods";
import { loadOwed } from "./payout-owed";
import type { Owed } from "./payout-request";
import { createServiceClient } from "./supabase/service";
import { PAYOUT_METHOD_LABELS, type SavedPayoutMethod } from "./types";

const NOTHING_OWED: Owed = { total: 0, lines: [], clips: [], held: [], counted: {}, capped: {} };

/** What the signed-in clipper can request now; null when it can't be worked
 *  out. Takes no user id on purpose: the read uses the service role. */
export const getOwed = cache(async (): Promise<Owed | null> => {
  if (!isLive()) return NOTHING_OWED;
  const userId = (await getSessionUser())?.id;
  if (!userId) return null;
  try {
    const db = createServiceClient();
    return db && (await loadOwed(db, userId));
  } catch (e) {
    console.error("[clipper-money] owed amount failed:", userId, e);
    return null;
  }
});

/** "none" and "unknown" differ: a failed lookup must not ask for a method the
 *  clipper already added. */
export type PayoutDestination = { id: string; label: string; address: string } | "none" | "unknown";

/** Where the next payout would go: the first saved method, by the same order
 *  that sends it. `show` says how much of the address the page may see. */
export function destinationOf(methods: SavedPayoutMethod[] | null, show: (address: string) => string): PayoutDestination {
  if (!methods) return "unknown";
  const [first] = methods;
  return first ? { id: first.id, label: PAYOUT_METHOD_LABELS[first.type], address: show(first.address) } : "none";
}

/** The same for the signed-in clipper, masked: for every page but Payments. */
export async function getPayoutDestination(): Promise<PayoutDestination> {
  const userId = (await getSessionUser())?.id;
  if (!userId && isLive()) return "unknown";
  return destinationOf(await readPayoutMethods(userId ?? ""), maskIdentifier);
}
