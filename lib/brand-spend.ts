/**
 * What campaigns have cost their brand: clipper earnings (paid, requested and
 * earned but not yet requested, migration 033) plus the platform fee.
 * Budget caps and brand funds are both compared with this, because a cap
 * includes the fee (#25: a $1,000 cap means the brand pays at most $1,000).
 * Every cap and funds check goes through here so they can't disagree.
 */
import { brandCost } from "./payout-math.ts";

export type Db = { from: (table: string) => any; rpc: (fn: string, args: any) => any };

/** One campaign's spend. Pass platform_take_rate if you already have it. */
export async function campaignSpend(
  db: Db,
  campaignId: string,
  takeRate?: number | null
): Promise<number> {
  let rate = takeRate;
  if (rate === undefined) {
    const { data, error } = await db.from("campaigns").select("platform_take_rate").eq("id", campaignId).single();
    if (error) throw new Error(`campaign fee read failed: ${error.message}`);
    rate = data?.platform_take_rate ?? null;
  }
  const { data, error } = await db.rpc("campaign_committed", { p_campaign: campaignId });
  if (error) throw new Error(`campaign total failed: ${error.message}`);
  return brandCost(Number(data ?? 0), rate);
}

/** Spend across all of a brand's campaigns, each with its own fee. */
export async function brandSpend(db: Db, brandId: string): Promise<number> {
  const { data, error } = await db.from("campaigns").select("id, platform_take_rate").eq("brand_id", brandId);
  if (error) throw new Error(`brand campaigns read failed: ${error.message}`);
  const spends = await Promise.all((data ?? []).map((c: any) => campaignSpend(db, c.id, c.platform_take_rate)));
  return spends.reduce((sum: number, s: number) => sum + s, 0);
}
