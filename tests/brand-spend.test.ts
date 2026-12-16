/**
 * Brand spend is exactly what clippers earned: there is no platform fee.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { brandSpend, campaignSpend } from "../lib/brand-spend.ts";

/** Fake db: campaign rows by id, clipper totals by campaign id. */
function fakeDb(campaigns: { id: string; brand_id: string }[], earned: Record<string, number>) {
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
      { id: "a", brand_id: "b1" },
      { id: "b", brand_id: "b1" },
      { id: "c", brand_id: "other" },
    ],
    { a: 800, b: 90, c: 400 }
  );

  it("is what clippers earned on one campaign, with nothing added", async () => {
    assert.equal(await campaignSpend(db, "a"), 800);
  });

  it("adds up a brand's campaigns and skips other brands'", async () => {
    // a: 800 + b: 90; c belongs to another brand.
    assert.equal(await brandSpend(db, "b1"), 890);
  });

  it("is zero for a brand with no campaigns", async () => {
    assert.equal(await brandSpend(db, "nobody"), 0);
  });
});
