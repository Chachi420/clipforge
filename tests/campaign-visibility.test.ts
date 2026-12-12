import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cleanVisibilityMinFollowers, hiddenFrom } from "../lib/campaign-visibility.ts";

describe("hiddenFrom", () => {
  it("shows every campaign when the rule is off", () => {
    assert.equal(hiddenFrom({ visibilityMinFollowers: null }, 0, false), false);
    assert.equal(hiddenFrom({ visibilityMinFollowers: undefined }, 0, false), false);
  });

  it("hides the campaign below the bar and shows it at or above", () => {
    const c = { visibilityMinFollowers: 10_000 };
    assert.equal(hiddenFrom(c, 9_999, false), true);
    assert.equal(hiddenFrom(c, 10_000, false), false);
    assert.equal(hiddenFrom(c, 50_000, false), false);
  });

  it("keeps showing a campaign the clipper already joined", () => {
    assert.equal(hiddenFrom({ visibilityMinFollowers: 10_000 }, 0, true), false);
  });
});

describe("cleanVisibilityMinFollowers", () => {
  it("turns the rule off for null", () => {
    assert.equal(cleanVisibilityMinFollowers(null), null);
  });

  it("keeps a positive whole number", () => {
    assert.equal(cleanVisibilityMinFollowers(5000), 5000);
  });

  it("rejects zero, negatives, fractions and non-numbers", () => {
    for (const bad of [0, -1, 1.5, Number.NaN, "100", undefined]) {
      assert.throws(() => cleanVisibilityMinFollowers(bad), /follower/i, String(bad));
    }
  });
});
