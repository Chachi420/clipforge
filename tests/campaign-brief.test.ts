/** The campaign page's one list of what to make, from the campaign's own fields. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { briefRows, clipNotes, phaseOf, rulesOf } from "../lib/campaign-brief.ts";
import type { Campaign } from "../lib/types.ts";

const base = {
  platforms: ["instagram"], payoutMethods: ["paypal", "upi"], promoFormats: ["video"], aspectRatios: ["9:16"],
  minClipsExpected: 1, eligibilityType: "open", platformTakeRate: 0.2, status: "active", daysLeft: 30,
} as unknown as Campaign;
const row = (over: Partial<Campaign>, label: string) => briefRows({ ...base, ...over }).find((r) => r.label === label);

describe("briefRows", () => {
  it("lists only what the brand set", () => {
    assert.deepEqual(briefRows(base).map((r) => [r.label, r.value]), [
      ["Post on", "Instagram"],
      ["Format", "Video clip, vertical 9:16"],
      ["How many", "At least 1 clip"],
      ["Upload by", "24 hours after you post"],
      ["Who can join", "Everyone"],
      ["Paid by", "PayPal, UPI"],
      ["Our fee", "20% of what you earn"],
    ]);
  });
  it("adds missing # and @, and makes both easy to copy", () => {
    assert.deepEqual(row({ requiredHashtags: ["kick", "#live"] }, "Hashtags"), { label: "Hashtags", value: "#kick #live", copy: "Copy hashtags" });
    assert.equal(row({ requiredTags: ["wondeedd", "@brand"] }, "Tag")?.value, "@wondeedd @brand");
  });
  it("words the clip length for every mix of limits", () => {
    assert.equal(row({ minDurationSec: 15, maxDurationSec: 60 }, "Length")?.value, "15 to 60 seconds");
    assert.equal(row({ minDurationSec: 15 }, "Length")?.value, "At least 15 seconds");
    assert.equal(row({ maxDurationSec: 60 }, "Length")?.value, "Up to 60 seconds");
  });
  it("shows the campaign's own fee, and none when it is 0", () => {
    assert.equal(row({ platformTakeRate: 0.125 }, "Our fee")?.value, "12.5% of what you earn");
    assert.equal(row({ platformTakeRate: null }, "Our fee")?.value, "20% of what you earn");
    assert.equal(row({ platformTakeRate: 0 }, "Our fee")?.value, "None");
  });
  it("says who can join in numbers", () => {
    assert.equal(row({ eligibilityType: "followers", minFollowers: 5000 }, "Who can join")?.value, "5,000+ followers on a verified account");
    assert.equal(row({ eligibilityType: "engagement", minAvgViews: 10_000 }, "Who can join")?.value, "10,000+ average views per clip");
    assert.equal(row({ eligibilityType: "invite_only" }, "Who can join")?.value, "Invited clippers only");
    assert.equal(row({ status: "private" }, "Who can join")?.value, "Invited clippers only");
    assert.equal(row({ visibilityMinFollowers: 2000 }, "Who can join")?.value, "2,000+ followers on a verified account");
  });
});

describe("phaseOf", () => {
  it("tells ended from paused: the scan pauses a campaign when its days run out", () => {
    assert.equal(phaseOf({ status: "paused", daysLeft: 0 }), "ended");
    assert.equal(phaseOf({ status: "paused", daysLeft: 9 }), "paused");
    assert.equal(phaseOf({ status: "active", daysLeft: 9 }), "active");
    assert.equal(phaseOf({ status: "private", daysLeft: 9 }), "private");
  });
});

describe("rulesOf", () => {
  it("numbers short one-line rules and drops the brand's own bullets", () => {
    assert.deepEqual(rulesOf("Take Video Assets from the Drive\n\n- Only top captions\n2) No reposts"), {
      list: ["Take Video Assets from the Drive", "Only top captions", "No reposts"],
    });
  });
  it("leaves longer writing as it was written", () => {
    const text = `Intro ${"x".repeat(300)}\n\nMore`;
    assert.deepEqual(rulesOf(text), { text });
  });
  it("leaves a single rule, a heading with points, and indented points alone", () => {
    for (const text of ["Be kind", "Do:\nTag us", "Tag us\n  on every post"]) assert.deepEqual(rulesOf(text), { text });
  });
  it("is null when there are none", () => assert.equal(rulesOf("  \n"), null));
});

describe("clipNotes", () => {
  const c = { minViewsPerPost: 1_000, status: "active", daysLeft: 5 } as const;
  const clips = [
    { id: "small", trackingStatus: "tracking", views: 860 },
    { id: "big", trackingStatus: "tracking", views: 48_200 },
    { id: "waiting", trackingStatus: "pending_review", views: 0 },
  ] as const;
  const held = { campaignId: "A", views: 48_200, need: 100_000, amount: 15.42 };

  it("explains a $0.00 on approved clips only", () => {
    assert.deepEqual(clipNotes(c, clips, held), {
      small: "Under 1,000 views, so it doesn’t count yet",
      big: "Counts once you reach 100K views in total",
    });
    assert.deepEqual(Object.keys(clipNotes(c, clips, undefined)), ["small"]);
  });
  it("promises nothing once the campaign has ended", () => {
    assert.deepEqual(clipNotes({ ...c, daysLeft: 0 }, clips, held), {
      small: "Under 1,000 views, so it didn’t count",
      big: "The campaign needed 100K views in total",
    });
  });
});
