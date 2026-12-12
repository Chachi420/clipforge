/**
 * A budget cap includes the fee (#25): spend = clipper earnings + fee, per
 * campaign, each campaign with its own fee.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { brandSpend, campaignSpend } from "../lib/brand-spend.ts";

/** Fake db: campaign rows by id, clipper totals by campaign id. */
function fakeDb(campaigns: { id: string; brand_id: string; platform_take_rate: number | null }[], earned: Record<string, number>) {
  return {
    from: () => ({
      select: () => ({
        eq: (col: string, val: string) => {
          const rows = campaigns.filter((c) => (c as any)[col] === val);
          return Object.assign(Promise.resolve({ data: rows, error: null }), {
            single: async () => ({ data: rows[0] ?? null, error: rows[0] ? null : { message: "not found" } }),
          });
        },
      }),
    }),
    rpc: async (_fn: string, args: { p_campaign: string }) => ({ data: earned[args.p_campaign] ?? 0, error: null }),
  };
}

describe("brand spend", () => {
  const db = fakeDb(
    [
      { id: "a", brand_id: "b1", platform_take_rate: null }, // default 20%
      { id: "b", brand_id: "b1", platform_take_rate: 0.1 },
      { id: "c", brand_id: "other", platform_take_rate: 0.2 },
    ],
    { a: 800, b: 90, c: 400 }
  );

  it("counts the fee on one campaign", async () => {
    assert.equal(await campaignSpend(db, "a"), 1000);
  });

  it("uses each campaign's own fee across a brand", async () => {
    // a: 800 / 0.8 = 1000, b: 90 / 0.9 = 100; c belongs to another brand.
    assert.equal(await brandSpend(db, "b1"), 1100);
  });

  it("is zero for a brand with no campaigns", async () => {
    assert.equal(await brandSpend(db, "nobody"), 0);
  });
});
