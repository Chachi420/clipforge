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
  it("prices views at the full rate per 100k: there is no fee", () => {
    assert.equal(estimateFromViews(250_000, 30), 75);
  });

  it("is zero with no views or no rate", () => {
    assert.equal(estimateFromViews(0, 30), 0);
    assert.equal(estimateFromViews(50_000, 0), 0);
  });

  it("rounds to whole cents", () => {
    assert.equal(estimateFromViews(41_200, 30), 12.36);
  });
});

describe("admin campaign stats", () => {
  it("reads bigint strings as numbers", () => {
    const s = toCampaignStats(row());
    assert.equal(s.trackedViews, 250000);
    assert.equal(s.clipCount, 12);
    assert.equal(s.clippers, 5);
    assert.equal(s.trackedClippers, 3);
    assert.equal(s.clipperPayout, 800);
  });

  it("shows a campaign with no row as all zeros", () => {
    assert.deepEqual(toCampaignStats(undefined), EMPTY_STATS);
  });

  it("treats null columns as zero", () => {
    const s = toCampaignStats(row({ tracked_views: null, committed: null }));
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
