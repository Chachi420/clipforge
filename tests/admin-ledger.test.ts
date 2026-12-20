/**
 * The brand wallet the admin panel shows (lib/admin-ledger.ts) must equal what
 * the rest of the app charges (lib/brand-spend.ts): top-ups minus, per
 * campaign, what clippers are owed (there is no fee).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { brandSpend } from "../lib/brand-spend.ts";
import {
  MAX_TOPUP_USD,
  RPC_CHUNK,
  campaignStatsRows,
  cleanTopupAmount,
  getBrandBalance,
  getBrandLedgers,
  latestViewsByClip,
} from "../lib/admin-ledger.ts";

type Campaign = { id: string; brand_id: string };
type Topup = { id: string; brand_id: string; amount: number };

/** Fake client: tables answer .select().in().order().range(), rpc answers by name. */
function fakeDb(opts: { campaigns: Campaign[]; topups: Topup[]; committed: Record<string, number>; views?: Record<string, number> }) {
  const rpcCalls: { fn: string; n: number }[] = [];
  const table = (rows: any[]) => ({
    select: () => ({
      in: (col: string, ids: string[]) => ({
        order: () => ({
          range: async (from: number, to: number) => ({
            data: rows.filter((r) => ids.includes(r[col])).slice(from, to + 1),
            error: null,
          }),
        }),
      }),
      // brand-spend.ts reads campaigns with .eq("brand_id", id)
      eq: async (col: string, val: string) => ({ data: rows.filter((r) => r[col] === val), error: null }),
    }),
  });
  return {
    rpcCalls,
    from: (name: string) => table(name === "brand_topups" ? opts.topups : opts.campaigns),
    rpc: async (fn: string, args: any) => {
      if (fn === "campaign_committed") return { data: opts.committed[args.p_campaign] ?? 0, error: null };
      if (fn === "admin_campaign_stats") {
        rpcCalls.push({ fn, n: args.p_campaign_ids.length });
        return {
          data: args.p_campaign_ids.map((id: string) => ({
            campaign_id: id, clip_count: 1, clippers: 1, tracked_clippers: 1, tracked_views: 0, committed: opts.committed[id] ?? 0,
          })),
          error: null,
        };
      }
      if (fn === "clip_latest_views") {
        return { data: args.p_clip_ids.map((id: string) => ({ clip_id: id, views: String(opts.views?.[id] ?? 0) })), error: null };
      }
      return { data: null, error: { message: `no function ${fn}` } };
    },
  };
}

const campaigns: Campaign[] = [
  { id: "a", brand_id: "b1" },
  { id: "b", brand_id: "b1" },
  { id: "c", brand_id: "b2" },
];
const topups: Topup[] = [
  { id: "t1", brand_id: "b1", amount: 1500 },
  { id: "t2", brand_id: "b1", amount: 500 },
  { id: "t3", brand_id: "b2", amount: 100 },
];
const committed = { a: 800, b: 90, c: 400 };

describe("admin brand ledger", () => {
  it("funded minus what clippers earned", async () => {
    const l = await getBrandLedgers(fakeDb({ campaigns, topups, committed }), ["b1", "b2"]);
    // b1 spent: 800 + 90
    assert.deepEqual(l.b1, { funded: 2000, spent: 890, balance: 1110 });
    // b2 spent: 400, over its $100 of funds
    assert.deepEqual(l.b2, { funded: 100, spent: 400, balance: -300 });
  });

  it("matches what brandSpend charges the same brand", async () => {
    const db = fakeDb({ campaigns, topups, committed });
    for (const brand of ["b1", "b2"]) {
      const ledger = await getBrandBalance(db, brand);
      assert.equal(ledger.spent, await brandSpend(db, brand));
    }
  });

  it("reuses stats already read and fetches only the missing campaigns", async () => {
    const db = fakeDb({ campaigns, topups, committed });
    const known = campaignStatsRows(db, ["a", "b"]); // the admin list already read these
    const l = await getBrandLedgers(db, ["b1", "b2"], known);
    assert.deepEqual(l.b1, { funded: 2000, spent: 890, balance: 1110 });
    assert.deepEqual(l.b2, { funded: 100, spent: 400, balance: -300 });
    assert.deepEqual(db.rpcCalls.map((c) => c.n), [2, 1]); // "c" only, not a, b, c again
  });

  it("makes no second stats call when every campaign is known", async () => {
    const db = fakeDb({ campaigns, topups, committed });
    await getBrandLedgers(db, ["b1", "b2"], campaignStatsRows(db, ["a", "b", "c"]));
    assert.equal(db.rpcCalls.length, 1);
  });

  it("one brand's balance is the same with shared stats as without", async () => {
    const db = fakeDb({ campaigns, topups, committed });
    const plain = await getBrandBalance(db, "b1");
    const shared = await getBrandBalance(db, "b1", campaignStatsRows(db, ["a"]));
    assert.deepEqual(shared, plain);
  });

  it("falls back to reading every campaign when the known stats failed", async () => {
    const db = fakeDb({ campaigns, topups, committed });
    const l = await getBrandLedgers(db, ["b1"], Promise.reject(new Error("boom")));
    assert.deepEqual(l.b1, { funded: 2000, spent: 890, balance: 1110 });
  });

  it("gives a brand with nothing a zero wallet, and an empty list no queries", async () => {
    const db = fakeDb({ campaigns, topups, committed });
    assert.deepEqual((await getBrandLedgers(db, ["nobody"])).nobody, { funded: 0, spent: 0, balance: 0 });
    assert.deepEqual(await getBrandLedgers(db, []), {});
    assert.equal(db.rpcCalls.length, 0); // no campaigns, so no stats call
  });

  it("sends ids to the database function in chunks", async () => {
    const db = fakeDb({ campaigns: [], topups: [], committed: {} });
    const ids = Array.from({ length: RPC_CHUNK * 2 + 1 }, (_, i) => `c${i}`);
    const rows = await campaignStatsRows(db, ids);
    assert.equal(rows.size, ids.length);
    assert.deepEqual(db.rpcCalls.map((c) => c.n).sort((x, y) => y - x), [RPC_CHUNK, RPC_CHUNK, 1]);
  });

  it("reads bigint-as-string views and keeps clips with no reading at 0", async () => {
    const v = await latestViewsByClip(fakeDb({ campaigns, topups, committed, views: { x: 1200 } }), ["x", "y"]);
    assert.deepEqual(v, { x: 1200, y: 0 });
  });

  it("names the migration when the database function is missing", async () => {
    const db = { ...fakeDb({ campaigns, topups, committed }), rpc: async () => ({ data: null, error: { message: "function not found" } }) };
    await assert.rejects(campaignStatsRows(db, ["a"]), /038_admin_stats\.sql/);
  });
});

describe("top-up amount", () => {
  it("rounds to cents", () => assert.equal(cleanTopupAmount("12.345"), 12.35));
  it("accepts the limit and refuses above it", () => {
    assert.equal(cleanTopupAmount(MAX_TOPUP_USD), MAX_TOPUP_USD);
    assert.throws(() => cleanTopupAmount(MAX_TOPUP_USD + 1), /at most/);
  });
  it("refuses zero, negative, empty and non-numbers", () => {
    for (const bad of [0, -5, "", "abc", NaN, Infinity, undefined]) assert.throws(() => cleanTopupAmount(bad));
  });
});
