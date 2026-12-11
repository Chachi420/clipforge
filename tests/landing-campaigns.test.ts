/** Landing page campaign order (lib/landing-campaigns.ts): funded first, then highest rate. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pickLandingCampaigns } from "../lib/landing-campaigns.ts";
import type { Campaign } from "../lib/types.ts";

const c = (slug: string, ratePer100k: number, brandId: string, payoutMode = "rate") =>
  ({ slug, ratePer100k, brandId, payoutMode }) as unknown as Campaign;

describe("pickLandingCampaigns", () => {
  it("puts funded brands first, then sorts by rate, pots last", () => {
    const live = [c("low", 10, "x"), c("pot", 0, "f", "pot"), c("high", 90, "x"), c("funded", 20, "f")];
    const out = pickLandingCampaigns(live, new Set(["f"])).map((x) => x.slug);
    assert.deepEqual(out, ["funded", "pot", "high", "low"]);
    assert.equal(live[0].slug, "low", "input array is not mutated");
  });

  it("caps at 6 cards", () => {
    const live = Array.from({ length: 9 }, (_, i) => c(`c${i}`, i, "x"));
    assert.equal(pickLandingCampaigns(live, new Set()).length, 6);
  });
});
