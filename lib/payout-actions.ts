"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { notifyPayoutsReady } from "@/lib/admin-email";
import { formatMoney } from "@/lib/format";
import { attempt } from "./action-result";
import { tracked } from "./flow-log";
import { loadOwed } from "./payout-owed";
import { cleanPayoutAddress, loadPayoutTarget, type PayoutTarget } from "./payout-methods";
import { MIN_PAYOUT_USD } from "./payout-math";
import { enforceLimits } from "./campaign-limits";

type Db = NonNullable<ReturnType<typeof createServiceClient>>;

/** `shownMethodId` is the payout method the page named beside the button. If
 *  another one gets the money by now, nothing is requested. */
async function requestPayout__impl(shownMethodId?: string): Promise<{ amount: number }> {
  const {
    data: { user },
  } = await createClient().auth.getUser();
  if (!user) redirect("/login");
  const db = createServiceClient();
  if (!db) throw new Error("Payouts aren't available right now.");

  const { data: profile, error: profileError } = await db
    .from("profiles")
    .select("status, display_name")
    .eq("id", user.id)
    .single();
  if (profileError) throw new Error("We couldn't load your account. Try again.");
  if (profile.status === "suspended") {
    throw new Error("Your account is suspended. Contact the team about your balance.");
  }

  let method: PayoutTarget | null;
  let owed: Awaited<ReturnType<typeof loadOwed>>;
  try {
    method = await loadPayoutTarget(db, user.id);
    owed = await loadOwed(db, user.id);
  } catch (e) {
    console.error("[payout] amount failed:", user.id, e);
    throw new Error("We couldn't work out your balance. Please try again.");
  }
  if (!method) throw new Error("Add a payout method first, so we know where to send the money.");
  if (shownMethodId !== undefined && shownMethodId !== method.id) {
    revalidatePath("/dashboard", "layout");
    throw new Error("Your payout method changed after this page loaded, so nothing was requested. Check where the money goes, then request again.");
  }

  // Saved before the address rules existed, or edited around them: the money
  // would go nowhere, so ask for a working address instead.
  try {
    cleanPayoutAddress(method.method, method.address);
  } catch {
    throw new Error("Your saved payout address isn't valid, so nothing was requested. Update it on the Payments page, then request again.");
  }

  if (owed.total < MIN_PAYOUT_USD) {
    throw new Error(
      `You need at least ${formatMoney(MIN_PAYOUT_USD)} to request a payout. Available now: ${formatMoney(owed.total)}.`
    );
  }

  const { data: ids, error } = await db.rpc("request_payout", {
    p_user: user.id,
    p_lines: owed.lines,
    p_clips: owed.clips,
    p_method: method.method,
    p_address: method.address,
  });
  if (error?.message.includes("payout_already_pending")) {
    throw new Error("You already have a payout request waiting. We'll pay that one first.");
  }
  if (error?.message.includes("payout_clips_changed")) {
    throw new Error("Your clips changed while we were working this out. Please try again.");
  }
  if (error) {
    console.error("[payout] request failed:", user.id, error.message);
    throw new Error("We couldn't record your request. Please try again.");
  }

  // The request is saved. Neither of these may turn it into an error.
  try {
    const { errors } = await enforceLimits(db, owed.lines.map((l) => l.campaignId));
    for (const message of errors) console.error("[payout] limit check:", message);
  } catch (e) {
    console.error("[payout] limit check failed:", user.id, e);
  }
  try {
    await tellAdmin(db, user.id, ids as string[], profile.display_name ?? "Clipper", method, owed.total);
  } catch (e) {
    console.error("[payout] admin notice failed:", user.id, e);
  }
  revalidatePath("/dashboard", "layout");
  return { amount: owed.total };
}

/** True when their last payout went somewhere else: the usual sign of a stolen
 *  account. A failed check must not stop the notice itself. */
async function addressChanged(db: Db, userId: string, payoutIds: string[], address: string): Promise<boolean> {
  const { data, error } = await db
    .from("payouts")
    .select("address")
    .eq("user_id", userId)
    .not("address", "is", null)
    .not("id", "in", `(${payoutIds.join(",")})`)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) console.error("[payout] last address check failed:", userId, error.message);
  const last = data?.[0]?.address as string | undefined;
  return last !== undefined && last.toLowerCase() !== address.toLowerCase();
}

/** Tell the admin there is money to send: one row per campaign, with the total. */
async function tellAdmin(
  db: Db,
  userId: string,
  payoutIds: string[],
  clipperName: string,
  method: { method: string; address: string },
  total: number
): Promise<void> {
  const { data: rows, error } = await db
    .from("payouts")
    .select("id, estimated_amount, total_views, total_clips, payout_cycles!inner(id, campaigns!inner(name))")
    .in("id", payoutIds);
  if (error) throw new Error(error.message);
  const today = new Date().toISOString().slice(0, 10);
  const warning = (await addressChanged(db, userId, payoutIds, method.address))
    ? "; NEW PAYOUT ADDRESS since their last payout, check with them first"
    : "";
  for (const row of (rows ?? []) as any[]) {
    await notifyPayoutsReady({
      cycleId: row.payout_cycles.id,
      cycleLabel: `requested ${today}, pay within 24 hours; this clipper's total is ${formatMoney(total)}${warning}`,
      campaignName: row.payout_cycles.campaigns.name,
      payouts: [
        {
          id: row.id,
          clipperName,
          amount: Number(row.estimated_amount ?? 0),
          views: Number(row.total_views ?? 0),
          clips: Number(row.total_clips ?? 0),
          method: method.method,
          address: method.address,
        },
      ],
    });
  }
}

export async function requestPayout(...args: Parameters<typeof requestPayout__impl>) {
  return tracked("payout_request", () => attempt(() => requestPayout__impl(...args)));
}
