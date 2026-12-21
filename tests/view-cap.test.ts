/** Max paid views per post: what a brand types, and what is shown back. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { capForViewer, cleanViewCap, DEFAULT_MAX_PAID_VIEWS, formatViewCap, parseViewCount } from "../lib/view-cap.ts";

describe("parseViewCount", () => {
  it("reads shorthand and plain numbers", () => {
    assert.equal(parseViewCount("1M"), 1_000_000);
    assert.equal(parseViewCount("200k"), 200_000);
    assert.equal(parseViewCount(" 1.5m "), 1_500_000);
    assert.equal(parseViewCount("2,000,000"), 2_000_000);
    assert.equal(parseViewCount("750000"), 750_000);
    assert.equal(parseViewCount("1 M"), 1_000_000);
  });

  it("returns null for anything that is not a count", () => {
    for (const bad of ["", "abc", "M", "-5", "1.2.3", "1e6", "NaN", "Infinity", "1mm", "0x10"]) {
      assert.equal(parseViewCount(bad), null, bad);
    }
  });

  it("rounds to a whole number", () => assert.equal(parseViewCount("1.0005k"), 1001));
});

describe("formatViewCap", () => {
  it("writes the short form back, exactly", () => {
    assert.equal(formatViewCap(2_000_000), "2M");
    assert.equal(formatViewCap(200_000), "200K");
    assert.equal(formatViewCap(1_500_000), "1.5M");
    assert.equal(formatViewCap(1_234_567), "1,234,567");
  });
  it("round-trips through the parser", () => {
    for (const n of [1_000, 200_000, 1_500_000, 1_234_567, DEFAULT_MAX_PAID_VIEWS]) {
      assert.equal(parseViewCount(formatViewCap(n)), n);
    }
  });
});

describe("cleanViewCap", () => {
  it("accepts a number at or above the per-post minimum", () => {
    assert.equal(cleanViewCap("1M", 1_000), 1_000_000);
    assert.equal(cleanViewCap(500_000, 500_000), 500_000);
  });
  it("refuses unreadable, tiny and below-minimum values with a message", () => {
    assert.throws(() => cleanViewCap("lots", 0), /like 1M or 200K/);
    assert.throws(() => cleanViewCap("500", 0), /at least 1,000/);
    assert.throws(() => cleanViewCap("100k", 200_000), /minimum views per post/);
  });
});

describe("capForViewer", () => {
  it("shows the cap to a clipper who joined and hides it from everyone else", () => {
    assert.equal(capForViewer(2_000_000, true), 2_000_000);
    assert.equal(capForViewer(2_000_000, false), null);
    assert.equal(capForViewer(null, true), null);
    assert.equal(capForViewer("junk", true), null);
  });
  it("is what every clipper-facing campaign passes through", () => {
    // lib/db.ts can't be loaded by this runner, so check the one line that matters.
    const db = readFileSync(new URL("../lib/db.ts", import.meta.url), "utf8");
    assert.match(db, /maxPaidViewsPerClip: capForViewer\(row\.max_paid_views_per_clip, isJoined\)/);
  });
});

describe("a minimum raised above the saved cap", () => {
  it("is refused with the same check as the cap", () => {
    assert.throws(() => cleanViewCap(2_000_000, 3_000_000), /minimum views per post/);
  });
});
