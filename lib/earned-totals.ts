/**
 * Saves what each campaign has earned but not yet requested
 * (campaign_unpaid, migration 033). Written by the daily budget check and by
 * the admin "Refresh views now" button (both through enforceLimits); read by budget limits and the bar.
 */
import { loadCampaignUnpaid } from "./payout-owed.ts";
import type { Db } from "./brand-spend.ts";

/** Returns the problems found; one campaign failing never stops the others. */
export async function refreshEarnedTotals(
  db: Db,
  campaignIds: string[],
  price: (db: Db, id: string) => Promise<number> = loadCampaignUnpaid
): Promise<string[]> {
  const errors: string[] = [];
  for (const id of campaignIds) {
    try {
      const amount = await price(db, id);
      const { error } = await db
        .from("campaign_unpaid")
        .upsert({ campaign_id: id, amount, updated_at: new Date().toISOString() });
      if (error) throw new Error(`unpaid total write failed: ${error.message}`);
    } catch (e: any) {
      errors.push(`campaign ${id}: ${e?.message ?? "unknown error"}`);
    }
  }
  return errors;
}
