import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { roundCents, brandCost, MIN_PAYOUT_USD, PLATFORM_TAKE_RATE } from "../lib/payout-math.ts";

describe("payout constants", () => {
  it("keeps the $10 minimum and the 20% default fee", () => {
    assert.equal(MIN_PAYOUT_USD, 10);
    assert.equal(PLATFORM_TAKE_RATE, 0.2);
  });

  it("rounds to cents", () => {
    assert.equal(roundCents(1.006), 1.01);
    assert.equal(roundCents(0.1 + 0.2), 0.3);
  });
});

describe("brandCost (a budget cap includes the fee)", () => {
  it("adds the fee back to what clippers earned", () => {
    // $800 to clippers at 20% means the brand spent $1,000.
    assert.equal(brandCost(800, 0.2), 1000);
  });

  it("uses the 20% default when the campaign has no fee of its own", () => {
    assert.equal(brandCost(800, null), 1000);
  });

  it("costs the brand exactly the earnings at 0%", () => {
    assert.equal(brandCost(500, 0), 500);
  });

  it("clamps a fee of 100% or more instead of dividing by zero", () => {
    assert.ok(Number.isFinite(brandCost(10, 1)));
  });
});
