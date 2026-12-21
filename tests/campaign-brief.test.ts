/** The campaign page's one list of what to make, from the campaign's own fields. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { briefRows, clipNotes, joinRows, phaseOf, rulesOf } from "../lib/campaign-brief.ts";
import { withoutMoney } from "../lib/public-campaigns.ts";
import type { Campaign } from "../lib/types.ts";

const base = {
  platforms: ["instagram"], payoutMethods: ["paypal", "upi"], promoFormats: ["video"], aspectRatios: ["9:16"],
  minClipsExpected: 1, eligibilityType: "open", status: "active", daysLeft: 30,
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
  it("says who can join in numbers", () => {
    assert.equal(row({ eligibilityType: "followers", minFollowers: 5000 }, "Who can join")?.value, "5,000+ followers on a verified account");
    assert.equal(row({ eligibilityType: "engagement", minAvgViews: 10_000 }, "Who can join")?.value, "10,000+ average views per clip");
    assert.equal(row({ eligibilityType: "invite_only" }, "Who can join")?.value, "Invited clippers only");
    assert.equal(row({ visibilityMinFollowers: 2000 }, "Who can join")?.value, "2,000+ followers on a verified account");
  });
});

describe("phaseOf", () => {
  it("tells ended from paused: the scan pauses a campaign when its days run out", () => {
    assert.equal(phaseOf({ status: "paused", daysLeft: 0 }), "ended");
    assert.equal(phaseOf({ status: "paused", daysLeft: 9 }), "paused");
    assert.equal(phaseOf({ status: "active", daysLeft: 9 }), "active");
    assert.equal(phaseOf({ status: "private", daysLeft: 9 }), "paused");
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
  it("leaves many long lines as text, so they can be cut short", () => {
    const text = Array(8).fill("y".repeat(150)).join("\n");
    assert.deepEqual(rulesOf(text), { text });
  });
  it("leaves a single rule, a heading with points, and indented points alone", () => {
    for (const text of ["Be kind", "Do:\nTag us", "Tag us\n  on every post"]) assert.deepEqual(rulesOf(text), { text });
  });
  it("is null when there are none", () => assert.equal(rulesOf("  \n"), null));
});

describe("joinRows", () => {
  it("tells a visitor where to post, who can join and how it pays, and nothing that is locked", () => {
    const rows = joinRows({ ...base, requiredHashtags: ["kick"], requiredTags: ["brand"], rules: "secret" } as Campaign);
    assert.deepEqual(rows.map((r) => r.label), ["Post on", "Who can join", "Paid by"]);
  });
});

describe("max paid views", () => {
  it("is a row after joining, in the short form, and absent when not set", () => {
    assert.equal(row({ maxPaidViewsPerClip: 2_000_000 }, "Max paid views")?.value, "2M per post");
    assert.equal(row({ maxPaidViewsPerClip: 200_000 }, "Max paid views")?.value, "200K per post");
    assert.equal(row({ maxPaidViewsPerClip: null }, "Max paid views"), undefined);
  });
  it("is left out of what visitors see before joining", () => {
    const labels = joinRows({ ...base, maxPaidViewsPerClip: 2_000_000 }).map((r) => r.label);
    assert.deepEqual(labels, ["Post on", "Who can join", "Paid by"]);
  });
  it("is stripped from campaigns sent to public pages", () => {
    assert.equal(withoutMoney({ ...base, maxPaidViewsPerClip: 2_000_000 }).maxPaidViewsPerClip, undefined);
  });
});

describe("clipNotes", () => {
  const c = { id: "A", minViewsPerPost: 1_000, status: "active", daysLeft: 5 } as const;
  const clip = (id: string, views: number, over = {}) => ({ id, trackingStatus: "tracking" as const, views, payout: 0, ...over });
  const small = clip("small", 860), big = clip("big", 48_200), paid = clip("paid", 120_000, { payout: 38.4 });
  const clips = [small, big, clip("waiting", 0, { trackingStatus: "pending_review" })];
  const held = [{ campaignId: "A", views: 48_200, need: 100_000, amount: 15.42 }];
  const none = { held: [], counted: {} };

  it("tells a clip at its cap that the views above it earn nothing", () => {
    const out = clipNotes(c, [clip("viral", 3_000_000, { payout: 800 })], { held: [], counted: { viral: 3_000_000 }, capped: { viral: 2_000_000 } });
    assert.equal(out.viral, "Paid for the first 2M views. Views above that earn nothing");
  });

  it("explains a $0.00 on approved clips only", () => {
    assert.deepEqual(clipNotes(c, clips, { held, counted: {} }), {
      small: "Under 1,000 views, so it doesn’t count yet",
      big: "Counts once you reach 100K views in total",
    });
    assert.deepEqual(Object.keys(clipNotes(c, clips, none)), ["small"]);
    assert.deepEqual(Object.keys(clipNotes(c, clips, null)), ["small"]);
  });
  it("promises nothing once the campaign has ended or is paused", () => {
    const stopped = "Under 1,000 views when the campaign stopped, so it doesn’t count";
    assert.deepEqual(clipNotes({ ...c, daysLeft: 0 }, clips, { held, counted: {} }), { small: stopped, big: "The campaign needed 100K views in total" });
    assert.deepEqual(clipNotes({ ...c, status: "paused" }, clips, { held, counted: {} }), { small: stopped, big: "The campaign needs 100K views in total" });
  });
  it("never says a clip that was paid doesn't count", () => {
    assert.deepEqual(clipNotes(c, [paid], { held, counted: {} }), { paid: "New views count once you reach 100K views in total" });
    assert.deepEqual(clipNotes({ ...c, minViewsPerPost: 500_000 }, [paid], none), {});
  });
  it("goes by the views that count, not the newest reading", () => {
    const ended = { ...c, daysLeft: 0 };
    assert.match(clipNotes(ended, [clip("x", 5_000)], { held: [], counted: { x: 900 } }).x, /^Under 1,000 views when/);
    assert.equal(clipNotes(ended, [clip("x", 60_000)], { held: [], counted: { x: 42_800 } }).x, "Only the 42.8K views from before the campaign stopped count");
    // A failed scan stores 0; pay keeps the last real reading.
    assert.deepEqual(clipNotes(c, [clip("x", 0)], { held: [], counted: { x: 5_000 } }), {});
  });
  it("gives the reason for a flag or a refusal", () => {
    const notes = clipNotes(c, [clip("f", 9, { trackingStatus: "flagged", reviewNote: "Bought views" }), clip("n", 9, { trackingStatus: "not_tracking", reviewNote: "Wrong song" })], none);
    assert.deepEqual(notes, { f: "Not counted for pay. Bought views", n: "Wrong song" });
  });
});
