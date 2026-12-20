/**
 * Admin reads that go through the database functions in migration 038, and the
 * brand wallet built on them. Plain module (no "use server", no framework
 * imports) so tests/ can load it; the admin actions pass in the service-role
 * client.
 *
 * Why not plain selects: one read returns at most 1,000 rows, so counts and
 * "latest views" read that way were silently wrong past that, and a balance
 * cost one query per brand plus one per campaign.
 */
import { roundCents } from "./payout-math.ts";
import { readInChunks } from "./payout-views.ts";
import type { StatsRow } from "./admin-campaign-stats.ts";

export type Db = { from: (table: string) => any; rpc: (fn: string, args: any) => any };

/** Ids sent to one database function call. Each returns at most one row per id. */
export const RPC_CHUNK = 500;

/** One top-up above this is almost certainly a typo (the brand form caps requests at $100,000). */
export const MAX_TOPUP_USD = 1_000_000;

const MIGRATION_HINT = " (run supabase/migrations/038_admin_stats.sql first)";

function rowsOrThrow<T>(what: string, res: { data: T[] | null; error: { message: string } | null }, hint = ""): T[] {
  if (res.error) throw new Error(`${what} failed: ${res.error.message}${hint}`);
  return res.data ?? [];
}

/** Calls a 038 database function for many ids, RPC_CHUNK at a time, in parallel. */
async function rpcInChunks<T>(db: Db, fn: string, argName: string, ids: string[], what: string): Promise<T[]> {
  const calls: Promise<T[]>[] = [];
  for (let i = 0; i < ids.length; i += RPC_CHUNK) {
    const args = { [argName]: ids.slice(i, i + RPC_CHUNK) };
    calls.push(Promise.resolve(db.rpc(fn, args)).then((res) => rowsOrThrow<T>(what, res, MIGRATION_HINT)));
  }
  return (await Promise.all(calls)).flat();
}

/** admin_campaign_stats for many campaigns, keyed by campaign id. */
export async function campaignStatsRows(db: Db, ids: string[]): Promise<Map<string, StatsRow>> {
  const rows = await rpcInChunks<StatsRow>(db, "admin_campaign_stats", "p_campaign_ids", ids, "campaign stats");
  return new Map(rows.map((r) => [r.campaign_id, r]));
}

/** Latest view count per clip. A failed fetch is stored as 0, so 0 never wins over a real reading. */
export async function latestViewsByClip(db: Db, clipIds: string[]): Promise<Record<string, number>> {
  const rows = await rpcInChunks<{ clip_id: string; views: number | string }>(
    db,
    "clip_latest_views",
    "p_clip_ids",
    clipIds,
    "clip views"
  );
  return Object.fromEntries(rows.map((r) => [r.clip_id, Number(r.views ?? 0)]));
}

export interface BrandLedger {
  funded: number;
  spent: number;
  balance: number;
}

/**
 * Wallet for many brands in a fixed number of queries, however many brands:
 * funded = sum(brand_topups.amount); spent = what each campaign owes clippers
 * (no fee on top, the same rule as lib/brand-spend.ts).
 */
export async function getBrandLedgers(
  db: Db,
  brandIds: string[],
  /** Stats the caller is already reading (the admin campaign list): only campaigns missing from it are fetched. */
  known?: Promise<Map<string, StatsRow>>
): Promise<Record<string, BrandLedger>> {
  const totals = new Map(brandIds.map((id) => [id, { funded: 0, spent: 0 }]));
  if (brandIds.length > 0) {
    const [topups, campaigns] = await Promise.all([
      readInChunks<any>(brandIds, async (chunk, from, to) =>
        rowsOrThrow("top-ups", await db.from("brand_topups").select("id, brand_id, amount").in("brand_id", chunk).order("id").range(from, to))
      ),
      readInChunks<any>(brandIds, async (chunk, from, to) =>
        rowsOrThrow("brand campaigns", await db.from("campaigns").select("id, brand_id").in("brand_id", chunk).order("id").range(from, to))
      ),
    ]);
    for (const t of topups) totals.get(t.brand_id)!.funded += Number(t.amount ?? 0);
    // A failed `known` read is the caller's to report; here it just means fetch everything.
    const have = (await known?.catch(() => undefined)) ?? new Map<string, StatsRow>();
    const missing = campaigns.map((c) => c.id).filter((id) => !have.has(id));
    const stats = missing.length ? new Map([...have, ...(await campaignStatsRows(db, missing))]) : have;
    for (const c of campaigns) {
      totals.get(c.brand_id)!.spent += Number(stats.get(c.id)?.committed ?? 0);
    }
  }
  return Object.fromEntries(
    [...totals].map(([id, t]) => [id, { funded: t.funded, spent: t.spent, balance: t.funded - t.spent }])
  );
}

export async function getBrandBalance(db: Db, brandId: string, known?: Promise<Map<string, StatsRow>>): Promise<BrandLedger> {
  return (await getBrandLedgers(db, [brandId], known))[brandId];
}

/** A top-up amount in whole cents, or an error saying what is wrong with it. */
export function cleanTopupAmount(raw: unknown): number {
  const amount = roundCents(Number(raw));
  if (!(amount > 0)) throw new Error("Amount must be positive.");
  if (amount > MAX_TOPUP_USD) {
    throw new Error(
      `A single top-up can be at most $${MAX_TOPUP_USD.toLocaleString("en-US")}. Check for a typo, or record it in parts.`
    );
  }
  return amount;
}
