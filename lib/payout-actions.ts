"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { insertNotificationInternal } from "@/lib/admin-internal";
import { notifyPayoutsReady } from "@/lib/admin-email";
import { formatMoney } from "@/lib/format";
import { attempt } from "./action-result";
import { loadOwed } from "./payout-owed";
import { loadPayoutMethods } from "./payout-methods";
import { MIN_PAYOUT_USD, roundCents } from "./payout-math";
import { readInChunks } from "./payout-views";

type Db = NonNullable<ReturnType<typeof createServiceClient>>;

async function requestPayout__impl(): Promise<{ amount: number }> {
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

  const method = (await loadPayoutMethods(db, [user.id])).get(user.id);
  if (!method) throw new Error("Add a payout method first, so we know where to send the money.");

  const owed = await loadOwed(db, user.id);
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
    await afterRequest(db, ids as string[], profile.display_name ?? "Clipper", method);
  } catch (e) {
    console.error("[payout] follow-up failed:", user.id, e);
  }
  revalidatePath("/dashboard", "layout");
  return { amount: owed.total };
}

/** Tell the admin there is money to send, and pause campaigns at their cap. */
async function afterRequest(
  db: Db,
  payoutIds: string[],
  clipperName: string,
  method: { method: string; address: string }
): Promise<void> {
  const { data: rows, error } = await db
    .from("payouts")
    .select(
      "id, estimated_amount, total_views, total_clips, payout_cycles!inner(id, campaigns!inner(id, name, status, budget_cap, brand_id))"
    )
    .in("id", payoutIds);
  if (error) throw new Error(error.message);
  const today = new Date().toISOString().slice(0, 10);
  for (const row of (rows ?? []) as any[]) {
    const campaign = row.payout_cycles.campaigns;
    await notifyPayoutsReady({
      cycleId: row.payout_cycles.id,
      cycleLabel: `requested ${today}, pay within 24 hours`,
      campaignName: campaign.name,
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
    await pauseAtBudgetCap(db, campaign);
  }
}

async function pauseAtBudgetCap(db: Db, campaign: any): Promise<void> {
  const cap = Number(campaign.budget_cap ?? 0);
  if (cap <= 0 || campaign.status !== "active") return;
  const { data: cycles, error } = await db.from("payout_cycles").select("id").eq("campaign_id", campaign.id);
  if (error) throw new Error(error.message);
  const payouts = await readInChunks<any>(
    (cycles ?? []).map((c: any) => c.id),
    async (chunk, from, to) => {
      const res = await db.from("payouts").select("estimated_amount").in("cycle_id", chunk).order("id").range(from, to);
      if (res.error) throw new Error(res.error.message);
      return res.data ?? [];
    }
  );
  const accrued = roundCents(payouts.reduce((s, p) => s + Number(p.estimated_amount ?? 0), 0));
  if (accrued < cap) return;

  // days_left 0 marks it ended, so clipper cards show "Closed".
  await db.from("campaigns").update({ status: "paused", days_left: 0 }).eq("id", campaign.id);
  if (!campaign.brand_id) return;
  const { data: brand } = await db.from("brands").select("owner_id").eq("id", campaign.brand_id).maybeSingle();
  if (!brand?.owner_id) return;
  await insertNotificationInternal(
    brand.owner_id,
    "campaign_paused",
    `Campaign "${campaign.name}" paused — budget cap reached`,
    `Payouts (${formatMoney(accrued)}) reached the campaign budget cap (${formatMoney(cap)}). It now shows as closed to clippers. To reopen it, raise the cap and add days in the campaign's Settings, then resume it.`
  );
}

export async function requestPayout() {
  return attempt(() => requestPayout__impl());
}
