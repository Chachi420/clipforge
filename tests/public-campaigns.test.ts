/** Public campaign list (lib/public-campaigns.ts): who can join, and in what order they show. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isJoinable, rankCampaigns } from "../lib/public-campaigns.ts";
import type { Campaign } from "../lib/types.ts";

const c = (slug: string, ratePer100k: number, brandId: string, payoutMode = "rate") =>
  ({ slug, ratePer100k, brandId, payoutMode }) as unknown as Campaign;

describe("rankCampaigns", () => {
  it("puts funded brands first, then sorts by rate, pots last", () => {
    const list = [c("low", 10, "x"), c("pot", 0, "f", "pot"), c("high", 90, "x"), c("funded", 20, "f")];
    const out = rankCampaigns(list, new Set(["f"])).map((x) => x.slug);
    assert.deepEqual(out, ["funded", "pot", "high", "low"]);
    assert.equal(list[0].slug, "low", "input array is not mutated");
  });
});

describe("isJoinable", () => {
  const camp = (status: string, daysLeft: number) => ({ status, daysLeft }) as unknown as Campaign;
  it("is true only for active campaigns with days left", () => {
    assert.equal(isJoinable(camp("active", 3)), true);
    assert.equal(isJoinable(camp("active", 0)), false, "ended");
    assert.equal(isJoinable(camp("private", 3)), false, "invite-only");
    assert.equal(isJoinable(camp("paused", 3)), false);
  });
});
