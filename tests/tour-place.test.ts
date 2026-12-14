/** Where the dashboard tour puts its card: always on screen, never over a target it can avoid. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { placeTip } from "../lib/tour-place.ts";

const desktop = { width: 1440, height: 900 };
const phone = { width: 390, height: 844 };
const tip = { width: 340, height: 220 };

describe("placeTip", () => {
  it("sits beside a nav item", () => {
    assert.deepEqual(placeTip({ left: 8, top: 190, width: 224, height: 44 }, tip, desktop), { left: 252, top: 190 });
  });
  it("sits under a section when there is room", () => {
    assert.deepEqual(placeTip({ left: 272, top: 100, width: 1120, height: 260 }, tip, desktop), { left: 272, top: 380 });
  });
  it("sits above when there is no room under", () => {
    assert.deepEqual(placeTip({ left: 272, top: 500, width: 1120, height: 360 }, tip, desktop), { left: 272, top: 260 });
  });
  it("stays inside the right edge", () => {
    assert.equal(placeTip({ left: 1200, top: 20, width: 220, height: 44 }, tip, desktop).left, 1084);
  });
  it("falls back to the bottom of the screen when the target fills it", () => {
    const at = placeTip({ left: 16, top: 60, width: 358, height: 780 }, { width: 358, height: 230 }, phone);
    assert.deepEqual(at, { left: 16, top: 598 });
  });
});
