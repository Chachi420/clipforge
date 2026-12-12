/**
 * Keeps what a campaign owes inside its budget cap and its brand's funds.
 *
 * Money owed but not yet requested counts, so a campaign is paused as soon as
 * it has earned its limit, not when clippers get round to asking. Pausing ends
 * the campaign, which stops further views counting. Runs daily after the view
 * scan (app/api/cron/enforce-limits) and after each payout request, so a
 * campaign can overshoot by at most the views gained between two scans.
 * One campaign failing never stops the others being checked.
 */
import { insertNotificationInternal } from "@/lib/admin-internal";
import { formatMoney } from "@/lib/format";
import { loadCampaignUnpaid } from "./payout-owed";
import { readAllById } from "./payout-views";
import { brandSpend, campaignSpend, type Db } from "./brand-spend";


function check<T>(what: string, res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(`${what} failed: ${res.error.message}`);
  return res.data;
}

/** @param campaignIds null: every campaign past admin review. */
export async function enforceLimits(
  db: Db,
  campaignIds: string[] | null
): Promise<{ paused: string[]; errors: string[] }> {
  const errors: string[] = [];
  const attempt = async (id: string, step: () => Promise<void>) => {
    try {
      await step();
    } catch (e: any) {
      errors.push(`campaign ${id}: ${e?.message ?? "unknown error"}`);
    }
  };
  const campaigns = await readAllById<any>(async (afterId, limit) => {
    let query = db
      .from("campaigns")
      .select("id, name, status, budget_cap, brand_id, platform_take_rate")
      .neq("status", "pending")
      .order("id")
      .limit(limit);
    if (campaignIds) query = query.in("id", campaignIds);
    if (afterId) query = query.gt("id", afterId);
    return check<any[]>("campaigns fetch", await query) ?? [];
  });

  // All totals first: a brand's total spans several campaigns.
  for (const c of campaigns) {
    await attempt(c.id, async () => {
      const amount = await loadCampaignUnpaid(db, c.id);
      check(
        "unpaid total write",
        await db.from("campaign_unpaid").upsert({ campaign_id: c.id, amount, updated_at: new Date().toISOString() })
      );
    });
  }

  const paused: string[] = [];
  // One spend total per brand per run, however many of its campaigns are checked.
  const brandSpent = new Map<string, Promise<number>>();
  for (const c of campaigns) {
    if (c.status !== "active") continue;
    await attempt(c.id, async () => {
      const reason = await limitReached(db, c, brandSpent);
      if (!reason) return;
      // days_left 0 marks it ended, so clipper cards show "Closed".
      check("pause", await db.from("campaigns").update({ status: "paused", days_left: 0 }).eq("id", c.id));
      paused.push(c.id);
      await tellBrand(db, c, reason);
    });
  }
  return { paused, errors };
}

// Caps and funds count the fee too (#25): a $1,000 cap means the brand pays at most $1,000.
async function limitReached(db: Db, campaign: any, brandSpent: Map<string, Promise<number>>): Promise<string | null> {
  const cap = Number(campaign.budget_cap ?? 0);
  if (cap > 0) {
    const spent = await campaignSpend(db, campaign.id, campaign.platform_take_rate);
    if (spent >= cap) return `spend (${formatMoney(spent)}) reached the budget cap (${formatMoney(cap)})`;
  }
  if (!campaign.brand_id) return null;
  if (!brandSpent.has(campaign.brand_id)) brandSpent.set(campaign.brand_id, brandSpend(db, campaign.brand_id));
  const committed = await brandSpent.get(campaign.brand_id)!;
  const topups = check<any[]>("topups fetch", await db.from("brand_topups").select("amount").eq("brand_id", campaign.brand_id));
  const funded = (topups ?? []).reduce((s, t) => s + Number(t.amount ?? 0), 0);
  if (committed > 0 && committed >= funded) {
    return `spend (${formatMoney(committed)}) reached the funds on your account (${formatMoney(funded)})`;
  }
  return null;
}

async function tellBrand(db: Db, campaign: any, reason: string): Promise<void> {
  if (!campaign.brand_id) return;
  const brand = check<any>("brand fetch", await db.from("brands").select("owner_id").eq("id", campaign.brand_id).maybeSingle());
  if (!brand?.owner_id) return;
  await insertNotificationInternal(
    brand.owner_id,
    "campaign_paused",
    `Campaign "${campaign.name}" paused`,
    `The campaign's ${reason}. It now shows as closed to clippers. To reopen it, add funds or raise the cap, add days in the campaign's Settings, then resume it.`
  );
}
