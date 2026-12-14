/** Which payout box the dashboard shows, and what each clip has earned. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canRequestPayout, payoutStep } from "../lib/payout-math.ts";
import { computeRequest, withEarned, type Owed } from "../lib/payout-request.ts";

const ready = { available: 25, requested: 0, hasMethod: true };

describe("payoutStep", () => {
  it("is ready from the minimum up", () => {
    assert.equal(payoutStep(ready), "ready");
    assert.equal(payoutStep({ ...ready, available: 10 }), "ready");
    assert.equal(payoutStep({ ...ready, available: 9.99 }), "below-minimum");
  });
  it("asks for a payout method at any balance", () => {
    assert.equal(payoutStep({ ...ready, hasMethod: false }), "no-method");
    assert.equal(payoutStep({ ...ready, available: 0, hasMethod: false }), "no-method");
  });
  it("says a request is waiting even if the method was removed since", () => {
    assert.equal(payoutStep({ available: 0, requested: 30, hasMethod: false }), "waiting");
    assert.equal(payoutStep({ available: null, requested: 30, hasMethod: true }), "waiting");
  });
  it("never reads a failed lookup as zero or as no method", () => {
    assert.equal(payoutStep({ ...ready, available: null }), "unknown");
    assert.equal(payoutStep({ ...ready, requested: null }), "unknown");
    assert.equal(payoutStep({ ...ready, hasMethod: null }), "unknown");
  });
});

it("offers the Request button exactly when the server would accept it", () => {
  for (const available of [0, 9.99, 10, 25])
    for (const requested of [0, 5])
      for (const hasMethod of [true, false]) {
        const s = { available, requested, hasMethod };
        assert.equal(payoutStep(s) === "ready", canRequestPayout(s), JSON.stringify(s));
      }
});

// Public profiles read clips too: another clipper's money must not travel with them.
it("keeps earnings out of the clips that public profiles read", () => {
  const db = readFileSync("lib/db.ts", "utf8");
  const shared = db.match(/const CLIP_SELECT = `([^`]*)`/)?.[1];
  assert.ok(shared);
  assert.doesNotMatch(shared, /payout/);
  const publicRead = db.slice(db.indexOf("export async function getPublicClips"));
  assert.match(publicRead.slice(0, publicRead.indexOf("\n}")), /\.select\(CLIP_SELECT\)/);
});

describe("withEarned", () => {
  const owed = (clips: { id: string; payout: number }[]): Owed => ({
    total: 0,
    lines: [],
    clips: clips.map((c) => ({ ...c, campaignId: "k", expected: null, paid_views: 1 })),
  });
  it("adds what is owed now to what was already requested", () => {
    const [a, b] = withEarned([{ id: "a", payout: 12.1 }, { id: "b", payout: 0 }], owed([{ id: "a", payout: 0.2 }]));
    assert.equal(a.earned, 12.3);
    assert.equal(b.earned, 0);
  });
  it("keeps what a flagged clip was paid before, and adds nothing", () => {
    assert.equal(withEarned([{ id: "f", payout: 5 }], owed([]))[0].earned, 5);
  });
  it("is unknown, not a partial figure, when the balance could not be read", () => {
    assert.equal(withEarned([{ id: "a", payout: 12 }], null)[0].earned, null);
  });
  it("stays the same through a request, and through a rejection", () => {
    const terms = new Map([["k", { rate: 30, takeRate: 0.2, minViewsPerPost: 0, minViewsTotal: 0, multiplier: 1, bountyRates: new Map() }]]);
    const clip = { id: "a", campaignId: "k", bountyId: null, earnsBonus: true, now: 74_800, prev: 24_800, paidViews: null };
    const before = computeRequest([clip], terms);
    assert.equal(withEarned([{ id: "a", payout: 0 }], before)[0].earned, 12);
    // What request_payout does (migration 033): the amount moves onto the clip and its views count as paid.
    const after = computeRequest([{ ...clip, prev: 74_800, paidViews: 74_800 }], terms);
    assert.equal(after.total, 0);
    assert.equal(withEarned([{ id: "a", payout: before.clips[0].payout }], after)[0].earned, 12);
    // reject_payout_request moves both back.
    assert.equal(withEarned([{ id: "a", payout: 0 }], computeRequest([clip], terms))[0].earned, 12);
  });
});
