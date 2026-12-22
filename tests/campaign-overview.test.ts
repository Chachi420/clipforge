/**
 * The campaign overlay's "paid out" and "top earners" numbers.
 * Top earners are shown to every clipper, so the output must carry
 * no identifiers — only rank, views and amount.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { paidProgress, summarisePayouts, topEarnersFor, type PayoutRow } from "../lib/campaign-overview-math.ts";

const row = (user_id: string, est: number | string | null, opts: Partial<PayoutRow> = {}): PayoutRow => ({
  user_id,
  status: "pending",
  estimated_amount: est,
  final_amount: null,
  total_views: 0,
  ...opts,
});

describe("summarisePayouts", () => {
  it("sums one user across cycles and shows only the top earner", () => {
    const { topEarners } = summarisePayouts([
      row("a", 10, { total_views: 100 }),
      row("a", 5, { total_views: 50 }),
      row("b", 20, { total_views: 400 }),
      row("c", 1, { total_views: 9 }),
    ]);
    assert.deepEqual(topEarners, [{ rank: 1, views: 400, amount: 20 }]);
  });

  it("ranks by estimated earned: requested or paid plus earned but not requested yet", () => {
    // Same numbers the admin Clippers table shows: $12.26 requested + $4.47 not requested = $16.73.
    const unrequested = new Map([
      ["a", { amount: 4.47, views: 100 }],
      ["b", { amount: 101.64, views: 3000 }],
    ]);
    const { topEarners, totalEarned } = summarisePayouts([row("a", 12.26, { total_views: 400 })], unrequested);
    assert.deepEqual(topEarners.map((t) => [t.amount, t.views]), [[101.64, 3000]]);
    // a ($12.26 + $4.47 = $16.73, 500 views) only wins once b is gone.
    const alone = summarisePayouts([row("a", 12.26, { total_views: 400 })], new Map([["a", { amount: 4.47, views: 100 }]]));
    assert.deepEqual(alone.topEarners.map((t) => [t.amount, t.views]), [[16.73, 500]]);
    // totalEarned stays payouts-only here; the caller adds the stored campaign total.
    assert.equal(totalEarned, 12.26);
  });

  it("uses final_amount when set, else estimated_amount", () => {
    const { topEarners } = summarisePayouts([
      row("a", 9, { final_amount: 7 }),
      row("b", 9),
    ]);
    assert.deepEqual(topEarners.map((t) => t.amount), [9]);
  });

  it("paidOut only counts status paid", () => {
    const { paidOut } = summarisePayouts([
      row("a", 9, { status: "paid", final_amount: 7 }),
      row("b", 9),
    ]);
    assert.equal(paidOut, 7);
  });

  it("totalEarned counts every payout, paid or not", () => {
    const { totalEarned, paidOut } = summarisePayouts([
      row("a", 9, { status: "paid", final_amount: 7 }),
      row("b", 9),
      row("c", 0),
    ]);
    assert.equal(totalEarned, 16);
    assert.equal(paidOut, 7);
  });

  it("drops zero earners and shows one", () => {
    const { topEarners } = summarisePayouts([
      row("a", 4), row("b", 3), row("c", 2), row("d", 1), row("z", 0),
    ]);
    assert.equal(topEarners.length, 1);
    assert.ok(topEarners.every((t) => t.amount > 0));
  });

  it("returns no identifiers", () => {
    const { topEarners } = summarisePayouts([row("secret-user-id", 5)]);
    assert.deepEqual(Object.keys(topEarners[0]).sort(), ["amount", "rank", "views"]);
  });

  it("handles numeric strings from Postgres and rounds to cents", () => {
    const { topEarners, paidOut } = summarisePayouts([
      row("a", "0.333", { status: "paid", total_views: "1000" }),
      row("a", "0.333"),
    ]);
    assert.equal(topEarners[0].amount, 0.67);
    assert.equal(topEarners[0].views, 1000);
    assert.equal(paidOut, 0.33);
  });

  it("empty input gives zero and no earners", () => {
    assert.deepEqual(summarisePayouts([]), { paidOut: 0, totalEarned: 0, topEarners: [] });
  });
});

describe("paidProgress", () => {
  it("uses the budget cap when set", () => {
    assert.deepEqual(paidProgress({ paidOut: 250, totalEarned: 900 }, 1000), { target: 1000, pct: 25, fullyPaid: false });
  });

  it("falls back to total earned with no cap", () => {
    assert.deepEqual(paidProgress({ paidOut: 112, totalEarned: 448 }, null), { target: 448, pct: 25, fullyPaid: false });
  });

  it("never reports fully paid when nothing was paid ($0 of $0)", () => {
    assert.deepEqual(paidProgress({ paidOut: 0, totalEarned: 0 }, null), { target: 0, pct: 0, fullyPaid: false });
  });

  it("fully paid once paid reaches the target, pct capped at 100", () => {
    assert.deepEqual(paidProgress({ paidOut: 1200, totalEarned: 1200 }, 1000), { target: 1000, pct: 100, fullyPaid: true });
  });

  it("treats a zero or negative cap as no cap", () => {
    assert.equal(paidProgress({ paidOut: 5, totalEarned: 10 }, 0).target, 10);
    assert.equal(paidProgress({ paidOut: 5, totalEarned: 10 }, -3).target, 10);
  });
});

describe("topEarnersFor", () => {
  const top = [{ rank: 1, views: 400, amount: 20 }];
  it("shows the top earner only once the campaign has ended (0 days left, same rule as isEnded)", () => {
    assert.deepEqual(topEarnersFor(0, top), top);
    assert.deepEqual(topEarnersFor(-1, top), top);
    assert.deepEqual(topEarnersFor(5, top), []);
  });
  it("the overview applies it and skips pricing live campaigns", () => {
    const src = readFileSync("lib/campaign-overview.ts", "utf8");
    assert.match(src, /topEarnersFor\(/);
    assert.match(src, /ended\s*\?\s*loadCampaignUnpaidByClipper/);
  });
});
