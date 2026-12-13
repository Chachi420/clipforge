/** What a clipper is owed when they ask to be paid (lib/payout-request.ts). */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeRequest, type CampaignTerms, type OwedClip } from "../lib/payout-request.ts";

// $40 per 100k views, 20% take: $0.00032 a view.
const terms = (over: Partial<CampaignTerms> = {}): CampaignTerms => ({
  rate: 40,
  takeRate: 0.2,
  minViewsPerPost: 0,
  minViewsTotal: 0,
  multiplier: 1,
  bountyRates: new Map(),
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
  ...over,
});

describe("computeRequest", () => {
  it("pays the follower bonus only on clips from verified pages", () => {
    const out = computeRequest(
      [clip("own"), clip("unproven", { earnsBonus: false })],
      new Map([["A", terms({ multiplier: 1.5 })]])
    );
    assert.deepEqual(out.clips.map((c) => [c.id, c.payout]), [["own", 48], ["unproven", 32]]);
  });

  it("pays the views not yet paid, across campaigns, as one total", () => {
    const out = computeRequest(
      [clip("1"), clip("2", { campaignId: "B", now: 50_000, prev: 20_000, paidViews: 20_000 })],
      new Map([["A", terms()], ["B", terms()]])
    );
    assert.equal(out.total, 41.6); // $32 + $9.60
    assert.deepEqual(out.lines, [
      { campaignId: "A", amount: 32, views: 100_000, clips: 1 },
      { campaignId: "B", amount: 9.6, views: 30_000, clips: 1 },
    ]);
    assert.deepEqual(out.clips, [
      { id: "1", campaignId: "A", expected: null, paid_views: 100_000, payout: 32 },
      { id: "2", campaignId: "B", expected: 20_000, paid_views: 50_000, payout: 9.6 },
    ]);
  });

  it("owes nothing once everything is paid, even if views dropped since", () => {
    const out = computeRequest([clip("1", { now: 90_000, prev: 100_000, paidViews: 100_000 })], new Map([["A", terms()]]));
    assert.deepEqual(out, { total: 0, lines: [], clips: [] });
  });

  it("leaves a clip under the per-post minimum unpaid, to be paid once it qualifies", () => {
    const t = new Map([["A", terms({ minViewsPerPost: 1_000 })]]);
    assert.deepEqual(computeRequest([clip("1", { now: 900 })], t).clips, []);
    assert.equal(computeRequest([clip("1", { now: 1_200 })], t).clips[0].paid_views, 1_200);
  });

  it("applies the campaign minimum to the clipper's total views there", () => {
    const t = new Map([["A", terms({ minViewsTotal: 25_000 })]]);
    assert.equal(computeRequest([clip("1", { now: 20_000 })], t).total, 0);
    assert.equal(computeRequest([clip("1", { now: 20_000 }), clip("2", { now: 10_000 })], t).total, 9.6);
  });

  it("uses the bounty rate and the follower multiplier", () => {
    const out = computeRequest(
      [clip("1", { bountyId: "b1" })],
      new Map([["A", terms({ bountyRates: new Map([["b1", 100]]), multiplier: 1.5 })]])
    );
    assert.equal(out.total, 120); // 100k views at $100, less 20%, times 1.5
  });

  it("skips clips of a campaign that cannot be priced", () => {
    assert.deepEqual(computeRequest([clip("1", { campaignId: "gone" })], new Map()).clips, []);
  });
});
