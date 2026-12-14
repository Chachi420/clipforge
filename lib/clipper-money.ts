/**
 * A clipper's money as the dashboard shows it, read at most once per request
 * however many parts of the page ask. The sums live in payout-request.ts and
 * payout-math.ts; this file only reads.
 */
import { cache } from "react";
import { getSessionUser } from "./auth";
import { isLive, maskIdentifier } from "./db";
import { paymentMethods as mockMethods } from "./mock";
import { loadOwed } from "./payout-owed";
import { loadPayoutMethods } from "./payout-methods";
import type { Owed } from "./payout-request";
import { createClient } from "./supabase/server";
import { createServiceClient } from "./supabase/service";
import { PAYOUT_METHOD_LABELS, type PayoutMethod } from "./types";

const NOTHING_OWED: Owed = { total: 0, lines: [], clips: [] };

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
export type PayoutDestination = { label: string; masked: string } | "none" | "unknown";

/** Where the next payout would go, by the same rule that sends it. */
export const getPayoutDestination = cache(async (): Promise<PayoutDestination> => {
  if (!isLive()) {
    const m = mockMethods.find((x) => x.isDefault);
    return m ? { label: PAYOUT_METHOD_LABELS[m.type], masked: m.masked } : "none";
  }
  const userId = (await getSessionUser())?.id;
  if (!userId) return "unknown";
  try {
    const m = (await loadPayoutMethods(createClient(), [userId])).get(userId);
    if (!m) return "none";
    return { label: PAYOUT_METHOD_LABELS[m.method as PayoutMethod] ?? m.method, masked: maskIdentifier(m.address) };
  } catch (e) {
    console.error("[clipper-money] payout method failed:", userId, e);
    return "unknown";
  }
});
