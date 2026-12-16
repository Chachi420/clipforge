import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  clipRowNotes,
  clipsHeaderLine,
  flaggedNotice,
  matchesQuery,
  parseStatuses,
  REVIEW_LATE_MS,
  showFilters,
  summarizeClips,
} from "../lib/clips-overview.ts";
import type { Clip } from "../lib/types.ts";

const NOW = Date.parse("2026-12-16T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();

function clip(over: Partial<Clip> = {}): Clip {
  return {
    id: "c1", campaignId: "camp", bountyId: null, platform: "tiktok", postUrl: "https://x.test/1",
    accountHandle: "@kiri", streamerName: "", trackingStatus: "tracking", views: 1000, likes: 80, comments: 20,
    engagementPct: 10, payout: 0, submittedAt: hoursAgo(48), ...over,
  };
}

describe("summarizeClips", () => {
  it("counts views, likes and comments on approved and flagged clips only", () => {
    const s = summarizeClips([
      clip({ id: "a", views: 1000, likes: 10, comments: 5 }),
      clip({ id: "b", trackingStatus: "flagged", views: 500, likes: 1, comments: 1 }),
      clip({ id: "c", trackingStatus: "pending_review", views: 9999, likes: 99, comments: 99 }),
      clip({ id: "d", trackingStatus: "not_tracking", views: 7777, likes: 77, comments: 77 }),
    ]);
    assert.equal(s.countedViews, 1500);
    assert.equal(s.likesAndComments, 17);
    assert.equal(s.approved, 2); // a and b; c (in review) and d (turned down) don't count
  });

  it("counts clips per status, with zero for a status nobody has", () => {
    const s = summarizeClips([clip({ id: "a" }), clip({ id: "b" }), clip({ id: "c", trackingStatus: "flagged" })]);
    assert.deepEqual(s.byStatus, { pending_review: 0, tracking: 2, flagged: 1, not_tracking: 0 });
  });

  it("lists only the platforms the clipper has used, in a fixed order", () => {
    const s = summarizeClips([clip({ id: "a", platform: "youtube" }), clip({ id: "b", platform: "tiktok" })]);
    assert.deepEqual(s.platforms, ["tiktok", "youtube"]);
  });
});

describe("clipsHeaderLine", () => {
  it("says the clips could not be read, never that there are none", () => {
    assert.match(clipsHeaderLine(null, NOW), /couldn't load/);
  });

  it("keeps the old line while there are no clips", () => {
    assert.equal(clipsHeaderLine([], NOW), "Your clips and the accounts you post from");
  });

  it("counts clips in review and promises 24 hours", () => {
    const line = clipsHeaderLine([clip({ trackingStatus: "pending_review", submittedAt: hoursAgo(2) })], NOW);
    assert.equal(line, "1 clip in review. We check within 24 hours.");
    const two = clipsHeaderLine(
      [clip({ id: "a", trackingStatus: "pending_review" }), clip({ id: "b", trackingStatus: "pending_review" })].map((c) => ({ ...c, submittedAt: hoursAgo(1) })),
      NOW
    );
    assert.match(two, /^2 clips in review/);
  });

  it("says a review is late once it has waited more than 24 hours", () => {
    const line = clipsHeaderLine([clip({ trackingStatus: "pending_review", submittedAt: hoursAgo(25) })], NOW);
    assert.match(line, /over 24 hours/);
    assert.match(line, /support/i);
  });

  it("is not late at exactly 24 hours", () => {
    const line = clipsHeaderLine([clip({ trackingStatus: "pending_review", submittedAt: new Date(NOW - REVIEW_LATE_MS).toISOString() })], NOW);
    assert.match(line, /in review/);
  });

  it("says nothing is in review when everything has been decided", () => {
    assert.equal(clipsHeaderLine([clip()], NOW), "Nothing in review.");
  });
});

describe("flaggedNotice", () => {
  it("is absent when no clip is flagged", () => {
    assert.equal(flaggedNotice([clip()]), null);
  });

  it("opens the clip itself when one is flagged", () => {
    const n = flaggedNotice([clip({ id: "f1", trackingStatus: "flagged" }), clip({ id: "ok" })]);
    assert.deepEqual(n, { count: 1, href: "/dashboard/clips?clip=f1" });
  });

  it("shows only the flagged clips when several are", () => {
    const n = flaggedNotice([clip({ id: "f1", trackingStatus: "flagged" }), clip({ id: "f2", trackingStatus: "flagged" })]);
    assert.deepEqual(n, { count: 2, href: "/dashboard/clips?status=flagged" });
  });
});

describe("parseStatuses", () => {
  it("accepts known statuses and drops anything else", () => {
    assert.deepEqual(parseStatuses("flagged"), ["flagged"]);
    assert.deepEqual(parseStatuses("tracking,<script>,flagged"), ["tracking", "flagged"]);
    assert.deepEqual(parseStatuses(undefined), []);
    assert.deepEqual(parseStatuses(["flagged", "tracking"]), []);
  });
});

describe("matchesQuery", () => {
  const c = clip({ accountHandle: "@KiriEdits" });
  it("matches the account or the campaign, ignoring case", () => {
    assert.ok(matchesQuery(c, "Suramya - Andha Pyar", "kiriedits"));
    assert.ok(matchesQuery(c, "Suramya - Andha Pyar", "ANDHA"));
    assert.ok(!matchesQuery(c, "Suramya - Andha Pyar", "wondeed"));
  });

  it("matches everything for a blank search", () => {
    assert.ok(matchesQuery(c, undefined, "   "));
  });

  it("copes with a campaign that could not be named", () => {
    assert.ok(!matchesQuery(c, undefined, "andha"));
  });
});

describe("clipRowNotes", () => {
  it("shows the saved reason on flagged and not-approved clips only", () => {
    const notes = clipRowNotes([
      clip({ id: "f", trackingStatus: "flagged", reviewNote: "caption missing the tag" }),
      clip({ id: "n", trackingStatus: "not_tracking", reviewNote: "already sent by another clipper" }),
      clip({ id: "a", trackingStatus: "tracking", reviewNote: "looks fine" }),
      clip({ id: "p", trackingStatus: "pending_review", reviewNote: "check later" }),
      clip({ id: "x", trackingStatus: "flagged", reviewNote: null }),
    ]);
    assert.deepEqual(notes, { f: "Not counted for pay. caption missing the tag", n: "already sent by another clipper" });
  });
});

describe("showFilters", () => {
  it("hides the filters while there are few clips and nothing is filtered", () => {
    assert.equal(showFilters(5, false), false);
  });

  it("shows them from 6 clips", () => {
    assert.equal(showFilters(6, false), true);
  });

  it("always shows them while a filter is on, or the filter could not be cleared", () => {
    assert.equal(showFilters(4, true), true);
  });
});
