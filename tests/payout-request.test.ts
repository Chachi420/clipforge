/** What a clipper is owed when they ask to be paid (lib/payout-request.ts). */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeRequest, type CampaignTerms, type OwedClip } from "../lib/payout-request.ts";

// $40 per 100k views: $0.0004 a view.
const terms = (over: Partial<CampaignTerms> = {}): CampaignTerms => ({
  rate: 40,
  minViewsPerPost: 0,
  minViewsTotal: 0,
  multiplier: 1,
  bountyRates: new Map(),
  maxViewsPerClip: null,
  ...over,
});

const clip = (id: string, over: Partial<OwedClip> = {}): OwedClip => ({
  id,
  campaignId: "A",
  bountyId: null,
  earnsBonus: true,
  now: 100_000,
  prev: 0,
  paidViews: null,
  keptViews: 0,
  ...over,
});

describe("computeRequest", () => {
  it("pays the follower bonus only on clips from verified pages", () => {
    const out = computeRequest(
      [clip("own"), clip("unproven", { earnsBonus: false })],
      new Map([["A", terms({ multiplier: 1.5 })]])
    );
    assert.deepEqual(out.clips.map((c) => [c.id, c.payout]), [["own", 60], ["unproven", 40]]);
  });

  it("pays the views not yet paid, across campaigns, as one total", () => {
    const out = computeRequest(
      [clip("1"), clip("2", { campaignId: "B", now: 50_000, prev: 20_000, paidViews: 20_000 })],
      new Map([["A", terms()], ["B", terms()]])
    );
    assert.equal(out.total, 52); // $40 + $12
    assert.deepEqual(out.lines, [
      { campaignId: "A", amount: 40, views: 100_000, clips: 1 },
      { campaignId: "B", amount: 12, views: 30_000, clips: 1 },
    ]);
    assert.deepEqual(out.clips, [
      { id: "1", campaignId: "A", expected: null, paid_views: 100_000, payout: 40 },
      { id: "2", campaignId: "B", expected: 20_000, paid_views: 50_000, payout: 12 },
    ]);
  });

  it("owes nothing once everything is paid, even if views dropped since", () => {
    const out = computeRequest([clip("1", { now: 90_000, prev: 100_000, paidViews: 100_000 })], new Map([["A", terms()]]));
    assert.deepEqual(out, { total: 0, lines: [], clips: [], held: [], counted: { "1": 90_000 }, capped: {} });
  });

  it("leaves a clip under the per-post minimum unpaid, to be paid once it qualifies", () => {
    const t = new Map([["A", terms({ minViewsPerPost: 1_000 })]]);
    assert.deepEqual(computeRequest([clip("1", { now: 900 })], t).clips, []);
    assert.equal(computeRequest([clip("1", { now: 1_200 })], t).clips[0].paid_views, 1_200);
  });

  it("applies the campaign minimum to the clipper's total views there", () => {
    const t = new Map([["A", terms({ minViewsTotal: 25_000 })]]);
    assert.equal(computeRequest([clip("1", { now: 20_000 })], t).total, 0);
    assert.equal(computeRequest([clip("1", { now: 20_000 }), clip("2", { now: 10_000 })], t).total, 12);
  });

  it("uses the bounty rate and the follower multiplier", () => {
    const out = computeRequest(
      [clip("1", { bountyId: "b1" })],
      new Map([["A", terms({ bountyRates: new Map([["b1", 100]]), multiplier: 1.5 })]])
    );
    assert.equal(out.total, 150); // 100k views at $100, times 1.5
  });

  it("skips clips of a campaign that cannot be priced", () => {
    assert.deepEqual(computeRequest([clip("1", { campaignId: "gone" })], new Map()).clips, []);
  });

  it("keeps what a campaign under its total minimum has built up, outside the balance", () => {
    const out = computeRequest(
      [clip("1", { now: 48_200 }), clip("2", { now: 12_600 }), clip("small", { now: 860 })],
      new Map([["A", terms({ minViewsPerPost: 1_000, minViewsTotal: 100_000 })]])
    );
    assert.deepEqual(out.held, [{ campaignId: "A", views: 60_800, need: 100_000, amount: 24.32 }]);
    assert.deepEqual([out.total, out.lines, out.clips], [0, [], []]);
  });

  it("holds nothing back once the total is reached", () => {
    const out = computeRequest([clip("1")], new Map([["A", terms({ minViewsTotal: 100_000 })]]));
    assert.deepEqual([out.held, out.total], [[], 40]);
  });
});

describe("computeRequest with a max paid views per post", () => {
  const cap = (n: number | null, extra: Partial<CampaignTerms> = {}) => new Map([["A", terms({ maxViewsPerClip: n, ...extra })]]);

  it("pays up to the cap and stores the capped views", () => {
    const out = computeRequest([clip("1", { now: 3_000_000 })], cap(2_000_000));
    assert.equal(out.total, 800);
    assert.equal(out.clips[0].paid_views, 2_000_000);
    assert.deepEqual(out.capped, { "1": 2_000_000 });
    assert.equal(out.counted["1"], 3_000_000);
  });

  it("pays everything with no cap, and tags nothing", () => {
    const out = computeRequest([clip("1", { now: 3_000_000 })], cap(null));
    assert.equal(out.total, 1200);
    assert.deepEqual(out.capped, {});
  });

  it("does not tag a clip that sits exactly under the cap", () => {
    assert.deepEqual(computeRequest([clip("1", { now: 1_999_999 })], cap(2_000_000)).capped, {});
  });

  it("tags a clip that reaches the cap", () => {
    assert.deepEqual(computeRequest([clip("1", { now: 2_000_000 })], cap(2_000_000)).capped, { "1": 2_000_000 });
  });

  it("pays nothing more once the capped views were paid", () => {
    const out = computeRequest([clip("1", { now: 3_000_000, prev: 2_000_000, paidViews: 2_000_000 })], cap(2_000_000));
    assert.equal(out.total, 0);
    assert.deepEqual(out.clips, []);
  });

  it("pays the difference when the cap is raised later", () => {
    const out = computeRequest([clip("1", { now: 3_000_000, prev: 2_000_000, paidViews: 2_000_000 })], cap(3_000_000));
    assert.equal(out.total, 400);
    assert.equal(out.clips[0].paid_views, 3_000_000);
  });

  it("keeps earned views when the cap is lowered", () => {
    const out = computeRequest([clip("1", { now: 3_000_000, prev: 1_500_000, paidViews: 1_500_000, keptViews: 2_000_000 })], cap(1_000_000));
    assert.equal(out.total, 200);
    assert.equal(out.clips[0].paid_views, 2_000_000);
  });

  it("never lowers views already paid on raw views", () => {
    const out = computeRequest([clip("1", { now: 3_400_000, prev: 3_000_000, paidViews: 3_000_000 })], cap(2_000_000));
    assert.equal(out.total, 0);
    assert.deepEqual(out.clips, []);
  });

  it("starts a late-submitted clip from its baseline", () => {
    assert.equal(computeRequest([clip("1", { now: 3_000_000, prev: 1_500_000 })], cap(2_000_000)).total, 200);
  });

  it("still checks the minimums on real views", () => {
    const held = computeRequest([clip("1", { now: 3_000_000 })], cap(400_000, { minViewsTotal: 1_000_000 }));
    assert.equal(held.held.length, 0);
    assert.equal(held.total, 160);
    const small = computeRequest([clip("1", { now: 400_000 })], cap(2_000_000, { minViewsPerPost: 500_000 }));
    assert.equal(small.total, 0);
  });

  it("applies bounty rates and multipliers to the capped views", () => {
    const out = computeRequest([clip("1", { now: 5_000_000 })], cap(2_000_000, { multiplier: 2 }));
    assert.equal(out.total, 1600);
  });

  it("treats a broken cap as no cap instead of paying NaN", () => {
    for (const bad of [0, -5, NaN]) {
      assert.equal(computeRequest([clip("1", { now: 300_000 })], cap(bad)).total, 120, String(bad));
    }
    assert.equal(computeRequest([clip("1", { now: 300_000 })], cap(150_000.7)).total, 60);
  });
});
