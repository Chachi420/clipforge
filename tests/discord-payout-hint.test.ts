/** What /earnings tells a clipper who can't request a payout yet. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { payoutHint } from "../lib/discord/payout-hint.ts";

const ready = { available: 25, requested: 0, hasMethod: true };

describe("payoutHint", () => {
  it("says nothing when the clipper can request", () => {
    assert.equal(payoutHint(ready), "");
  });
  it("says a request is already waiting", () => {
    assert.match(payoutHint({ ...ready, requested: 30 }), /waiting|already/i);
  });
  it("says how to add a payout method", () => {
    assert.match(payoutHint({ ...ready, hasMethod: false }), /\/payout-method add/);
  });
  it("says what the minimum is", () => {
    assert.match(payoutHint({ ...ready, available: 4 }), /\$10/);
  });
  it("says so when the balance couldn't be worked out", () => {
    for (const failed of [{ available: null }, { requested: null }, { hasMethod: null }]) {
      assert.match(payoutHint({ ...ready, ...failed }), /couldn't load/i);
    }
  });
});
