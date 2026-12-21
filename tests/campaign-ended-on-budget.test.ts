// A campaign at its budget cap has ended: uploads stop at once, and every clipper
// screen says "Ended" (issue #144). Source-level checks, like the other budget tests.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f: string) => readFileSync(f, "utf8");

describe("uploads stop at the budget cap", () => {
  const actions = read("lib/actions.ts");
  const gate = actions.indexOf("Budget gate");
  const funds = actions.indexOf("brand_topups", gate);

  it("uploadClips compares committed spend with the real cap, before the brand-funds check", () => {
    assert.ok(gate > 0, "budget gate exists");
    assert.ok(gate < funds, "budget gate runs before the funds check");
    const block = actions.slice(gate, funds);
    assert.match(block, /budget_cap/);
    assert.match(block, /campaignSpend\(svc/);
    assert.match(block, /committed >= budgetCap/);
    assert.match(block, /throw new Error\(CAMPAIGN_ENDED\)/);
  });
  it("ends the campaign through the one shared function, and never reads the admin ratio", () => {
    const block = actions.slice(gate, funds);
    assert.match(block, /endCampaign\(svc/);
    assert.doesNotMatch(block, /budgetRatio|ratioPreview|budget_display_ratio/);
  });
  it("a cap of 0 or none skips the check", () => {
    assert.match(actions.slice(gate, funds), /if \(budgetCap > 0\)/);
  });
});

describe("one way to end a campaign", () => {
  const limits = read("lib/campaign-limits.ts");
  it("endCampaign pauses it with 0 days left and tells the brand", () => {
    assert.match(limits, /export async function endCampaign/);
    assert.match(limits, /update\(\{ status: "paused", days_left: 0 \}\)/);
    assert.match(limits, /await tellBrand\(db, campaign, reason\)/);
  });
  it("the daily check uses it too, so both paths behave the same", () => {
    assert.match(limits, /await endCampaign\(db, c, reason\)/);
  });
  it("the brand can still resume (resume asks for more days first)", () => {
    assert.match(read("lib/brand-actions.ts"), /async function resumeCampaign__impl/);
  });
});

describe("one word for the same state", () => {
  it("campaign cards, pop-up and facts say Ended, never Closed", () => {
    const meta = read("components/campaign-meta.tsx");
    assert.doesNotMatch(meta, /"Closed"/);
    assert.equal((meta.match(/"Ended"/g) ?? []).length >= 3, true);
    assert.doesNotMatch(read("components/CampaignCard.tsx"), />Closed</);
    assert.match(read("components/CampaignBrief.tsx"), /"Ended"/);
  });
  it("the brand's notification says ended, not closed", () => {
    assert.match(read("lib/campaign-limits.ts"), /shows as ended to clippers/);
  });
});
