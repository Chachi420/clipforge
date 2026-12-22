/**
 * The campaign budget bar: real earned money against the real budget, only
 * when the brand turned it on, and never a dollar amount on public pages.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { budgetPct, wantsBudgetProgress, withBudgetProgress } from "../lib/budget-progress.ts";
import { refreshEarnedTotals } from "../lib/earned-totals.ts";
import { withoutMoney } from "../lib/public-campaigns.ts";
import type { Campaign } from "../lib/types.ts";

const camp = (id: string, over: Partial<Campaign> = {}) =>
  ({ id, daysLeft: 5, budgetCap: 2000, showBudgetProgress: true, ...over }) as Campaign;

const dbWith = (result: { data: unknown; error: { message: string } | null }) => {
  const calls: any[] = [];
  return { calls, rpc: async (fn: string, args: object) => (calls.push({ fn, args }), result) };
};

describe("budgetPct", () => {
  it("rounds down, so it says 100% only when the budget is used up", () => {
    assert.equal(budgetPct(1400, 2000), 70);
    assert.equal(budgetPct(1999, 2000), 99);
    assert.equal(budgetPct(2000, 2000), 100);
    assert.equal(budgetPct(2100, 2000), 100);
  });
  it("shows at least 1% once anything is earned", () => {
    assert.equal(budgetPct(1, 2000), 1);
    assert.equal(budgetPct(0, 2000), 0);
  });
});

describe("withBudgetProgress", () => {
  it("reads every campaign in one query and skips off, uncapped and ended ones", async () => {
    const db = dbWith({ data: [{ campaign_id: "a", earned: "1400" }], error: null });
    const list = [camp("a"), camp("b"), camp("off", { showBudgetProgress: false }), camp("nocap", { budgetCap: undefined }), camp("ended", { daysLeft: 0 })];
    const out = await withBudgetProgress(() => db, list);
    assert.deepEqual(db.calls, [{ fn: "campaigns_earned", args: { p_campaigns: ["a", "b"] } }]);
    assert.deepEqual(out.map((c) => c.budgetProgress), [{ earned: 1400, pct: 70 }, undefined, undefined, undefined, undefined]);
  });
  it("never shows clippers more than the budget (admins see the real overshoot elsewhere)", async () => {
    const db = dbWith({ data: [{ campaign_id: "a", earned: "2694.40" }], error: null });
    const out = await withBudgetProgress(() => db, [camp("a", { budgetCap: 2600 })]);
    assert.deepEqual(out[0].budgetProgress, { earned: 2600, pct: 100 });
  });
  it("makes no query when no campaign uses it", async () => {
    const list = [camp("a", { showBudgetProgress: false })];
    assert.equal(await withBudgetProgress(() => assert.fail("no client needed"), list), list);
  });
  it("shows no bar when the read fails, never a made-up 0%", async () => {
    const out = await withBudgetProgress(() => dbWith({ data: null, error: { message: "down" } }), [camp("a")]);
    assert.equal(out[0].budgetProgress, undefined);
  });
});

it("public pages get the percent, never the dollars", () => {
  const out = withoutMoney(camp("a", { budgetProgress: { earned: 1400, pct: 70 } }));
  assert.deepEqual(out.budgetProgress, { pct: 70 });
  assert.equal(withoutMoney(camp("a")).budgetProgress, undefined);
});

it("refreshEarnedTotals saves each campaign's total, and one failure doesn't stop the rest", async () => {
  const saved: any[] = [];
  const db = { from: () => ({ upsert: async (row: any) => (saved.push(row), { error: null }) }), rpc: async () => ({}) };
  const errors = await refreshEarnedTotals(db as any, ["a", "bad", "c"], async (_db, id) => {
    if (id === "bad") throw new Error("read failed");
    return id === "a" ? 5 : 7;
  });
  assert.deepEqual(saved.map((r) => [r.campaign_id, r.amount]), [["a", 5], ["c", 7]]);
  assert.deepEqual(errors, ["campaign bad: read failed"]);
});

it("the refresh button updates the earned totals after the scan, and ends campaigns that reached their cap", () => {
  const src = readFileSync("lib/admin-refresh-views.ts", "utf8");
  // enforceLimits refreshes the totals and then ends any campaign at its cap,
  // so the bar can never say 100% while the campaign still reads Active.
  assert.ok(src.indexOf("await enforceLimits(db,") > src.indexOf("scanViews(db)"));
});

it("the bar says paid to clippers (the owner's wording), and replaces the pop-up's own paid line", () => {
  assert.match(readFileSync("components/BudgetProgress.tsx", "utf8"), /paid to clippers of/);
  assert.match(readFileSync("components/campaign-overlay-sections.tsx", "utf8"), /\{!campaign\.budgetProgress && !campaign\.ratioPreview && \(/);
});

describe("the switch needs a budget", () => {
  it("is on only with a switch and a cap, typed or numeric", () => {
    assert.equal(wantsBudgetProgress(true, 2000), true);
    assert.equal(wantsBudgetProgress(true, "2000"), true);
    for (const cap of [0, "", "0", null, undefined, "abc"]) assert.equal(wantsBudgetProgress(true, cap), false, String(cap));
    assert.equal(wantsBudgetProgress(false, 2000), false);
    assert.equal(wantsBudgetProgress(undefined, 2000), false);
  });
  it("is checked on the server too, not only in the forms", () => {
    const src = readFileSync("lib/brand-actions.ts", "utf8");
    assert.match(src, /wantsBudgetProgress\(input\.showBudgetProgress, input\.budgetCap\)/);
    assert.match(src, /wantsBudgetProgress\(show, cap\)/);
  });
});
