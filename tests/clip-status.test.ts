import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { requireFlagReason, reviewPromise, reviewReason } from "../lib/clip-status.ts";

describe("flag reasons", () => {
  it("refuses a flag with no reason", () => {
    for (const empty of [undefined, null, "", "   "]) assert.throws(() => requireFlagReason(empty), /Add a reason/);
    assert.equal(requireFlagReason("  bought views "), "bought views");
  });

  it("tells the clipper why, and that the clip isn't counted for pay", () => {
    const shown = reviewReason("flagged", "bought views");
    assert.match(shown!.title, /not counted for pay/);
    assert.equal(shown!.body, "bought views");
  });

  it("still explains an older flag saved without a reason", () => {
    assert.ok(reviewReason("flagged", null)!.body);
  });

  it("never shows an admin's note on a clip that is approved or in review", () => {
    assert.equal(reviewReason("tracking", "looks fine"), null);
    assert.equal(reviewReason("pending_review", "check later"), null);
  });
});

it("the review promise reads right for one link and for several", () => {
  assert.match(reviewPromise(1), /verify it within 24 hours/);
  assert.match(reviewPromise(3), /verify them within 24 hours/);
});
