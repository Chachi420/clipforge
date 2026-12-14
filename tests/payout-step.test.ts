/** Which payout box the dashboard shows, and what each clip has earned. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { payoutStep } from "../lib/payout-math.ts";
import { withEarned, type Owed } from "../lib/payout-request.ts";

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
});
