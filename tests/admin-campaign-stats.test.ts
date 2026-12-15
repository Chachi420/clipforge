/**
 * The numbers on the admin campaign page: views, active clippers and what the
 * campaign owes. The SQL (038) does the counting; this is the TypeScript half.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BUDGET_WARN_AT, EMPTY_STATS, budgetHealth, estimateFromViews, toCampaignStats, type StatsRow } from "../lib/admin-campaign-stats.ts";

const row = (over: Partial<StatsRow> = {}): StatsRow => ({
  campaign_id: "c1",
  clip_count: 12,
  clippers: 5,
  tracked_clippers: 3,
  tracked_views: "250000", // bigint comes back from the API as a string
  committed: "800",
  ...over,
});

describe("estimate from views", () => {
  it("prices views at the rate per 100k, minus the fee for clippers", () => {
    // 250,000 views at $30 per 100k = $75 for the brand; clippers get 80% of it.
    assert.deepEqual(estimateFromViews(250_000, 30, 0.2), { brand: 75, clippers: 60 });
  });

  it("uses the campaign's own fee, and the default when it has none", () => {
    assert.equal(estimateFromViews(100_000, 10, 0.1).clippers, 9);
    assert.equal(estimateFromViews(100_000, 10, null).clippers, 8);
  });

  it("is zero with no views or no rate", () => {
    assert.deepEqual(estimateFromViews(0, 30, 0.2), { brand: 0, clippers: 0 });
    assert.deepEqual(estimateFromViews(50_000, 0, 0.2), { brand: 0, clippers: 0 });
  });

  it("rounds to whole cents", () => {
    assert.equal(estimateFromViews(41_200, 30, 0.2).brand, 12.36);
  });
});

describe("admin campaign stats", () => {
  it("reads bigint strings as numbers", () => {
    const s = toCampaignStats(row(), 0.2);
    assert.equal(s.trackedViews, 250000);
    assert.equal(s.clipCount, 12);
    assert.equal(s.clippers, 5);
    assert.equal(s.trackedClippers, 3);
  });

  it("prices the brand's cost with the campaign's own fee", () => {
    assert.equal(toCampaignStats(row({ committed: 800 }), 0.2).brandCost, 1000);
    assert.equal(toCampaignStats(row({ committed: 90 }), 0.1).brandCost, 100);
  });

  it("uses the default fee when the campaign has none", () => {
    assert.equal(toCampaignStats(row({ committed: 800 }), null).brandCost, 1000);
  });

  it("shows a campaign with no row as all zeros", () => {
    assert.deepEqual(toCampaignStats(undefined, 0.2), EMPTY_STATS);
  });

  it("keeps a campaign with no clips at zero", () => {
    const s = toCampaignStats(row({ clip_count: 0, clippers: 0, tracked_clippers: 0, tracked_views: 0, committed: 0 }), 0.2);
    assert.equal(s.clippers, 0);
    assert.equal(s.clipperPayout, 0);
    assert.equal(s.brandCost, 0);
  });

  it("treats null columns as zero", () => {
    const s = toCampaignStats(row({ tracked_views: null, committed: null }), 0.2);
    assert.equal(s.trackedViews, 0);
    assert.equal(s.clipperPayout, 0);
  });
});

describe("budget health", () => {
  it("is ok with no cap, or a cap of zero", () => {
    assert.equal(budgetHealth(5000, null), "ok");
    assert.equal(budgetHealth(5000, undefined), "ok");
    assert.equal(budgetHealth(5000, 0), "ok");
  });

  it("warns from the warn share of the cap, and is over at the cap", () => {
    assert.equal(budgetHealth(1000 * BUDGET_WARN_AT - 0.01, 1000), "ok");
    assert.equal(budgetHealth(1000 * BUDGET_WARN_AT, 1000), "warn");
    assert.equal(budgetHealth(999.99, 1000), "warn");
    assert.equal(budgetHealth(1000, 1000), "over");
    assert.equal(budgetHealth(1500, 1000), "over");
  });
});
