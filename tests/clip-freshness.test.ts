/**
 * The 24-hour freshness rule: a post counts only if it was published no more
 * than 24 h before the clipper submitted it. Pure functions, no I/O.
 * Table-driven from the spec (handoff 5.2).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  classifyFreshness,
  parsePostedAt,
  freshnessRejection,
  backfillPatch,
  applyBackfill,
  FRESHNESS_WINDOW_MS,
  CLOCK_SKEW_GRACE_MS,
} from "../lib/clip-freshness.ts";

const HOUR = 60 * 60 * 1000;
const SUBMITTED = new Date("2026-12-10T12:00:00.000Z");
const before = (ms: number) => new Date(SUBMITTED.getTime() - ms);
const after = (ms: number) => new Date(SUBMITTED.getTime() + ms);

describe("classifyFreshness", () => {
  const cases: [string, Date | null, string][] = [
    ["2 h before", before(2 * HOUR), "fresh"],
    ["exactly 24 h before (inclusive)", before(FRESHNESS_WINDOW_MS), "fresh"],
    ["24 h + 1 ms before", before(FRESHNESS_WINDOW_MS + 1), "stale"],
    ["24 h + 1 s before", before(FRESHNESS_WINDOW_MS + 1000), "stale"],
    ["3 days before", before(72 * HOUR), "stale"],
    ["2 min after (clock skew)", after(2 * 60 * 1000), "fresh"],
    ["exactly the skew grace after", after(CLOCK_SKEW_GRACE_MS), "fresh"],
    ["grace + 1 ms after", after(CLOCK_SKEW_GRACE_MS + 1), "future"],
    ["2 h after (scheduled / bogus)", after(2 * HOUR), "future"],
    ["null (API failed / private)", null, "unknown"],
    ["invalid date", new Date("not a date"), "unknown"],
  ];
  for (const [name, postedAt, status] of cases) {
    it(`${name} -> ${status}`, () => {
      assert.equal(classifyFreshness(postedAt, SUBMITTED).status, status);
    });
  }

  it("reports age in ms, null when unknown", () => {
    assert.equal(classifyFreshness(before(2 * HOUR), SUBMITTED).ageMs, 2 * HOUR);
    assert.equal(classifyFreshness(null, SUBMITTED).ageMs, null);
  });

  it("is exact across a DST change (compares instants, not wall-clock days)", () => {
    // US clocks went back on 2026-11-01; 24 real hours earlier is still fresh.
    const submitted = new Date("2026-11-01T20:00:00.000Z");
    const posted = new Date(submitted.getTime() - 24 * HOUR);
    assert.equal(classifyFreshness(posted, submitted).status, "fresh");
  });
});

describe("parsePostedAt", () => {
  it("parses ISO strings", () => {
    assert.equal(parsePostedAt("2026-12-10T09:30:00.000Z")?.toISOString(), "2026-12-10T09:30:00.000Z");
  });
  it("parses epoch seconds and epoch milliseconds", () => {
    assert.equal(parsePostedAt(1765359000)?.toISOString(), "2025-12-10T09:30:00.000Z");
    assert.equal(parsePostedAt(1765359000000)?.toISOString(), "2025-12-10T09:30:00.000Z");
  });
  it("treats missing, garbage and implausible values as unknown", () => {
    for (const bad of [null, undefined, "", "soon", "1765359000", {}, NaN, Infinity, 0, "1970-01-01T00:00:00Z", "1999-01-01"]) {
      assert.equal(parsePostedAt(bad), null, String(bad));
    }
  });
});

describe("freshnessRejection", () => {
  it("accepts fresh and unknown posts", () => {
    assert.equal(freshnessRejection(classifyFreshness(before(HOUR), SUBMITTED)), null);
    assert.equal(freshnessRejection(classifyFreshness(null, SUBMITTED)), null);
  });
  it("says how old a stale post is, in hours under 2 days and days after", () => {
    const hours = freshnessRejection(classifyFreshness(before(30 * HOUR), SUBMITTED));
    assert.match(hours ?? "", /30 hours old/);
    const days = freshnessRejection(classifyFreshness(before(72 * HOUR), SUBMITTED));
    assert.match(days ?? "", /3 days old/);
    assert.match(days ?? "", /within 24 hours/);
  });
  it("never calls a stale post '24 hours old' (it is over the limit)", () => {
    const msg = freshnessRejection(classifyFreshness(before(24 * HOUR + 30 * 60 * 1000), SUBMITTED));
    assert.match(msg ?? "", /25 hours old/);
    assert.doesNotMatch(msg ?? "", /\b24 hours old/);
  });
  it("rejects a post dated in the future", () => {
    assert.match(freshnessRejection(classifyFreshness(after(2 * HOUR), SUBMITTED)) ?? "", /future/);
  });
});

describe("backfillPatch (scan cron, clips that predate posted_at)", () => {
  it("does nothing when the platform gave no date", () => {
    assert.equal(backfillPatch(null, SUBMITTED), null);
  });
  it("records posted_at only when the post was fresh", () => {
    assert.deepEqual(backfillPatch(before(HOUR), SUBMITTED), { posted_at: before(HOUR).toISOString() });
  });
  it("flags a post that was stale at submission, keeping posted_at", () => {
    const posted = before(72 * HOUR);
    assert.deepEqual(backfillPatch(posted, SUBMITTED), {
      posted_at: posted.toISOString(),
      tracking_status: "flagged",
      review_note: "post older than 24h at submission",
    });
  });
  it("only records posted_at for clips submitted before the rule existed (no flag, no clawback)", () => {
    for (const posted of [before(72 * HOUR), after(2 * HOUR)]) {
      assert.deepEqual(backfillPatch(posted, SUBMITTED, false), { posted_at: posted.toISOString() });
    }
  });
  it("flags a post dated after submission", () => {
    const posted = after(2 * HOUR);
    assert.deepEqual(backfillPatch(posted, SUBMITTED), {
      posted_at: posted.toISOString(),
      tracking_status: "flagged",
      review_note: "post date is after submission",
    });
  });
});

describe("applyBackfill (writes the patches)", () => {
  type Call = { id: string; patch: Record<string, unknown>; filters: string[] };
  function fakeDb(failIds: string[] = []) {
    const updates: Call[] = [];
    const db = {
      from: (table: string) => {
        assert.equal(table, "clips");
        return {
          update: (patch: Record<string, unknown>) => {
            const call: Call = { id: "", patch, filters: [] };
            const chain: any = {
              eq: (col: string, val: string) => {
                call.filters.push(`${col}=${val}`);
                if (col === "id") call.id = val;
                return chain;
              },
              is: (col: string, val: null) => {
                call.filters.push(`${col} is ${val}`);
                return chain;
              },
              then: (resolve: (v: unknown) => void) => {
                if (failIds.includes(call.id)) return resolve({ error: { message: "boom" } });
                updates.push(call);
                return resolve({ error: null });
              },
            };
            return chain;
          },
        };
      },
    };
    return { db, updates };
  }
  const row = (id: string, platformDate: unknown, enforced = true) => ({
    id,
    submitted_at: SUBMITTED.toISOString(),
    freshness_enforced: enforced,
    platformPostedAt: platformDate,
  });

  it("records fresh posts, flags stale ones, skips unknown dates", async () => {
    const { db, updates } = fakeDb();
    const res = await applyBackfill(db, [
      row("fresh", before(HOUR).toISOString()),
      row("stale", before(72 * HOUR).toISOString()),
      row("nodate", null),
      row("garbage", "soon"),
    ]);
    assert.deepEqual(res, { backfilled: 2, flagged: 1, errors: [] });
    assert.deepEqual(updates.map((u) => u.id), ["fresh", "stale"]);
    assert.equal(updates[1].patch.tracking_status, "flagged");
  });

  it("never flags a clip submitted before the rule existed", async () => {
    const { db, updates } = fakeDb();
    const res = await applyBackfill(db, [row("legacy", before(72 * HOUR).toISOString(), false)]);
    assert.deepEqual(res, { backfilled: 1, flagged: 0, errors: [] });
    assert.equal(updates[0].patch.tracking_status, undefined);
  });

  it("only touches a clip that is still tracking and still has no posted_at", async () => {
    // The scan reads clips minutes before it writes; an admin may have
    // rejected or unflagged one in between, and that must not be overwritten.
    const { db, updates } = fakeDb();
    await applyBackfill(db, [row("a", before(HOUR).toISOString())]);
    assert.deepEqual(updates[0].filters, ["id=a", "tracking_status=tracking", "posted_at is null"]);
  });

  it("reports a failed write and keeps going", async () => {
    const { db, updates } = fakeDb(["bad"]);
    const res = await applyBackfill(db, [
      row("bad", before(HOUR).toISOString()),
      row("good", before(HOUR).toISOString()),
    ]);
    assert.equal(res.backfilled, 1);
    assert.deepEqual(res.errors, ["clip bad: boom"]);
    assert.deepEqual(updates.map((u) => u.id), ["good"]);
  });
});
