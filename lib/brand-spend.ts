/**
 * What campaigns have cost their brand: clipper earnings (paid, requested and
 * earned but not yet requested, migration 033). There is no platform fee, so
 * this is exactly what clippers get. Budget caps and brand funds are both
 * compared with this; every cap and funds check goes through here so they
 * can't disagree.
 */
import { roundCents } from "./payout-math.ts";

export type Db = { from: (table: string) => any; rpc: (fn: string, args: any) => any };

/** One campaign's spend. */
export async function campaignSpend(db: Db, campaignId: string): Promise<number> {
  const { data, error } = await db.rpc("campaign_committed", { p_campaign: campaignId });
  if (error) throw new Error(`campaign total failed: ${error.message}`);
  return roundCents(Number(data ?? 0));
}

/** Spend across all of a brand's campaigns. */
export async function brandSpend(db: Db, brandId: string): Promise<number> {
  const { data, error } = await db.from("campaigns").select("id").eq("brand_id", brandId);
  if (error) throw new Error(`brand campaigns read failed: ${error.message}`);
  const spends = await Promise.all((data ?? []).map((c: any) => campaignSpend(db, c.id)));
  return spends.reduce((sum: number, s: number) => sum + s, 0);
}
