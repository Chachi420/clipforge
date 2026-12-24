/** Follower rate tiers: any multiplier above 0, no upper limit (#152). */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanRateTiers } from "../lib/rate-tiers.ts";

describe("cleanRateTiers", () => {
  it("keeps any multiplier above 0, however large or small", () => {
    assert.deepEqual(
      cleanRateTiers([{ minFollowers: 10_000, multiplier: 0.1 }, { minFollowers: 1_000_000, multiplier: 250 }]),
      [{ min_followers: 10_000, multiplier: 0.1 }, { min_followers: 1_000_000, multiplier: 250 }]
    );
  });

  it("refuses multipliers that break the money maths", () => {
    for (const bad of [0, -1, NaN, Infinity, "abc" as unknown as number]) {
      assert.throws(() => cleanRateTiers([{ minFollowers: 0, multiplier: bad }]), /above 0/, String(bad));
    }
  });

  it("floors follower counts and clamps them at 0", () => {
    assert.deepEqual(cleanRateTiers([{ minFollowers: -5, multiplier: 2 }, { minFollowers: 1500.7, multiplier: 2 }]).map((t) => t.min_followers), [0, 1500]);
  });

  it("refuses follower counts the database can't store", () => {
    for (const bad of [NaN, Infinity, 3_000_000_000, "abc" as unknown as number]) {
      assert.throws(() => cleanRateTiers([{ minFollowers: bad, multiplier: 2 }]), /follower count/, String(bad));
    }
    assert.equal(cleanRateTiers([{ minFollowers: 2_147_483_647, multiplier: 2 }])[0].min_followers, 2_147_483_647);
  });

  it("validates tiers before the campaign row or the old tiers are touched", () => {
    const src = readFileSync(new URL("../lib/brand-actions.ts", import.meta.url), "utf8");
    const create = src.slice(src.indexOf("async function createCampaignBrief__impl"));
    assert.ok(create.indexOf("cleanRateTiers(") < create.indexOf('.from("campaigns")'));
    const update = src.slice(src.indexOf("async function updateCampaignSettings__impl"));
    assert.ok(update.indexOf("cleanRateTiers(") < update.indexOf('from("campaign_rate_tiers").delete()'));
  });

  it("is used by every tier write in brand-actions", () => {
    const src = readFileSync(new URL("../lib/brand-actions.ts", import.meta.url), "utf8");
    // Each insert must be fed by cleanRateTiers: directly, or through `tiers`.
    const inserts = [...src.matchAll(/from\("campaign_rate_tiers"\)\.insert\(\s*([\s\S]{0,80})/g)].map((m) => m[1]);
    assert.equal(inserts.length, 2);
    for (const arg of inserts) assert.match(arg, /^tiers\.map/, arg);
    assert.match(src, /const tiers = cleanRateTiers\(input\.rateTiers \?\? \[\]\)/);
    assert.match(src, /const tiers = patch\.rateTiers === undefined \? undefined : cleanRateTiers\(patch\.rateTiers\)/);
  });
});
