import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { roundCents, MIN_PAYOUT_USD } from "../lib/payout-math.ts";

describe("payout constants", () => {
  it("keeps the $10 minimum", () => {
    assert.equal(MIN_PAYOUT_USD, 10);
  });

  it("rounds to cents", () => {
    assert.equal(roundCents(1.006), 1.01);
    assert.equal(roundCents(0.1 + 0.2), 0.3);
  });
});
