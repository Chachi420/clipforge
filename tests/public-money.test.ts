/**
 * Product rule (20 Dec 2026): campaign rates and budgets are for signed-in
 * clippers only. Public pages must strip them on the server, because a client
 * component's props ship to the browser even when the card hides them.
 */
import { it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { withoutMoney } from "../lib/public-campaigns.ts";
import type { Campaign } from "../lib/types.ts";

it("withoutMoney removes every money field and keeps the rest", () => {
  const c = { id: "1", name: "X", ratePer100k: 5, platformRates: { youtube: 7 }, budgetCap: 500, potValue: 100, bountyPot: 50 } as unknown as Campaign;
  const out = withoutMoney(c);
  assert.equal(out.ratePer100k, 0);
  for (const key of ["platformRates", "budgetCap", "potValue", "bountyPot"] as const) assert.equal(out[key], undefined, key);
  assert.equal(out.name, "X");
  assert.equal(c.ratePer100k, 5, "input is not mutated");
});

it("every public page that lists campaigns strips money before rendering", () => {
  const pages = ["app/campaigns/page.tsx", "app/clipping-jobs-india/page.tsx"];
  for (const page of pages) {
    const src = readFileSync(page, "utf8");
    assert.ok(src.includes("<CampaignGrid"), `${page} no longer renders campaigns: update this list`);
    const grids = src.match(/<CampaignGrid[\s\S]*?campaigns=\{(\w+)\}/g) ?? [];
    for (const g of grids) {
      const name = g.match(/campaigns=\{(\w+)\}/)![1];
      assert.match(src, new RegExp(`const ${name} = [^;]*\\.map\\(withoutMoney\\)`), `${page}: ${name} must go through withoutMoney`);
    }
  }
});
