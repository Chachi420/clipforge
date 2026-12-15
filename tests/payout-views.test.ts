/**
 * Per-clip period views for the payout close (lib/payout-views.ts).
 *
 * The seam is loadPeriodViews(): it is handed a view reader and the
 * clips being paid, and returns each clip's latest and baseline view count.
 * The SQL function's own rules (ties, cutoff) live in migration 039.
 * Expected values are hand-worked, not recomputed.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  loadPeriodViews,
  readInChunks,
  readAllById,
  SNAPSHOT_PAGE_SIZE,
  type ViewBoundsReader,
} from "../lib/payout-views.ts";

interface Reading { clip_id: string; scanned_at: string; views: number }

/** Answers like clip_view_bounds (migration 039). */
function fakeReader(table: Reading[]): ViewBoundsReader {
  return async (clipIds, asOf) =>
    clipIds.flatMap((clip_id) => {
      const seen = table
        .filter((r) => r.clip_id === clip_id && r.views > 0 && (!asOf || r.scanned_at <= asOf))
        .sort((x, y) => x.scanned_at.localeCompare(y.scanned_at));
      return seen.length ? [{ clip_id, earliest: seen[0].views, latest: seen[seen.length - 1].views }] : [];
    });
}

const snap = (clip_id: string, scanned_at: string, views: number): Reading => ({ clip_id, scanned_at, views });

const legacy = (id: string, paidViews: number | null = null) => ({
  id,
  postedAt: null,
  freshnessEnforced: false,
  submittedAt: "2026-11-14T10:00:00.000Z",
  paidViews,
});
const fresh = (id: string, paidViews: number | null = null) => ({
  id,
  postedAt: "2026-11-14T04:00:00.000Z",
  freshnessEnforced: true,
  submittedAt: "2026-11-14T10:00:00.000Z",
  paidViews,
});
const upload = [
  snap("a", "2026-11-14T10:00:00.000Z", 5000), // upload-time snapshot
  snap("a", "2026-11-28T00:00:00.000Z", 9000),
];

describe("loadPeriodViews: where a clip starts counting", () => {
  it("starts from what has already been paid", async () => {
    const out = await loadPeriodViews(fakeReader(upload), [fresh("a", 6000)]);
    assert.deepEqual(out.get("a"), { now: 9000, prev: 6000 });
  });

  it("a fresh clip never paid starts from zero, however late it was approved", async () => {
    const out = await loadPeriodViews(fakeReader(upload), [fresh("a")]);
    assert.deepEqual(out.get("a"), { now: 9000, prev: 0 });
  });

  it("a legacy clip never paid starts from its earliest snapshot", async () => {
    const out = await loadPeriodViews(fakeReader(upload), [legacy("a")]);
    assert.deepEqual(out.get("a"), { now: 9000, prev: 5000 });
  });

  it("a stale clip (flagged, then unflagged) does not get the zero start", async () => {
    const stale = { ...fresh("a"), postedAt: "2026-11-01T00:00:00.000Z" };
    const out = await loadPeriodViews(fakeReader(upload), [stale]);
    assert.deepEqual(out.get("a"), { now: 9000, prev: 5000 });
  });

  it("ignores 0-view readings, both as the earliest and as the latest", async () => {
    const table = [
      snap("a", "2026-11-14T10:00:00.000Z", 0),
      snap("a", "2026-11-15T00:00:00.000Z", 40000),
      snap("a", "2026-11-28T00:00:00.000Z", 41000),
      snap("a", "2026-11-30T00:00:00.000Z", 0),
    ];
    const out = await loadPeriodViews(fakeReader(table), [legacy("a")]);
    assert.deepEqual(out.get("a"), { now: 41000, prev: 40000 });
  });

  it("a clip with no snapshots has zero views both ends", async () => {
    const out = await loadPeriodViews(fakeReader([]), [legacy("a")]);
    assert.deepEqual(out.get("a"), { now: 0, prev: 0 });
  });
});

describe("loadPeriodViews: many clips", () => {
  it("asks for at most one answer page of clips at a time and covers them all", async () => {
    const clips = Array.from({ length: SNAPSHOT_PAGE_SIZE + 1 }, (_, i) => legacy(`c${i}`));
    const table = clips.map((c, i) => snap(c.id, "2026-11-14T10:00:00.000Z", 100 + i));
    const asked: number[] = [];
    const out = await loadPeriodViews((ids, asOf) => (asked.push(ids.length), fakeReader(table)(ids, asOf)), clips);
    assert.deepEqual(asked, [SNAPSHOT_PAGE_SIZE, 1]);
    assert.equal(out.get(`c${SNAPSHOT_PAGE_SIZE}`)?.now, 100 + SNAPSHOT_PAGE_SIZE);
  });

  it("passes on the cutoff of an ended campaign", async () => {
    const out = await loadPeriodViews(fakeReader(upload), [legacy("a")], "2026-11-20T00:00:00.000Z");
    assert.deepEqual(out.get("a"), { now: 5000, prev: 5000 });
  });
});

describe("loadPeriodViews: replay", () => {
  it("returns the same result when run twice over the same data", async () => {
    const table = [
      snap("a", "2026-10-31T12:00:00.000Z", 400),
      snap("a", "2026-11-20T00:00:00.000Z", 1500),
      snap("b", "2026-11-14T10:00:00.000Z", 50),
      snap("b", "2026-11-20T00:00:00.000Z", 90),
    ];
    const clips = [
      legacy("a"),
      fresh("b"),
    ];
    const first = await loadPeriodViews(fakeReader(table), clips);
    const second = await loadPeriodViews(fakeReader(table), clips);
    assert.deepEqual([...first], [...second]);
  });

  it("surfaces a reader failure instead of returning partial views", async () => {
    const failing: ViewBoundsReader = async () => {
      throw new Error("snapshots fetch failed: boom");
    };
    await assert.rejects(
      loadPeriodViews(failing, [legacy("a")]),
      /snapshots fetch failed/
    );
  });
});

describe("readInChunks", () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `id${i}`);

  it("splits ids into chunks of ID_CHUNK and returns every row", async () => {
    const seenSizes: number[] = [];
    const rows = await readInChunks(ids(250), async (chunk) => {
      seenSizes.push(chunk.length);
      return chunk.map((id) => ({ id }));
    });
    assert.deepEqual(seenSizes.sort((a, b) => a - b), [50, 100, 100]);
    assert.equal(rows.length, 250);
  });

  it("keeps reading a chunk until a short page comes back", async () => {
    // One chunk owns 2,300 rows; pages of 1000 -> 1000, 1000, 300.
    const ranges: Array<[number, number]> = [];
    const rows = await readInChunks(ids(3), async (_chunk, from, to) => {
      ranges.push([from, to]);
      const have = Math.max(0, Math.min(2300 - from, to - from + 1));
      return Array.from({ length: have }, (_, i) => ({ n: from + i }));
    });
    assert.deepEqual(ranges, [
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
    assert.equal(rows.length, 2300);
  });

  it("makes no read for an empty id list", async () => {
    let calls = 0;
    const rows = await readInChunks([], async () => {
      calls += 1;
      return [];
    });
    assert.equal(calls, 0);
    assert.deepEqual(rows, []);
  });

  it("rejects when any read fails", async () => {
    await assert.rejects(
      readInChunks(ids(150), async (chunk) => {
        if (chunk[0] === "id100") throw new Error("read failed: boom");
        return [];
      }),
      /read failed/
    );
  });
});

describe("readAllById", () => {
  const id = (n: number) => `k${String(n).padStart(6, "0")}`;

  it("returns each row once even when a row is inserted behind the cursor mid-read", async () => {
    const table = Array.from({ length: 2500 }, (_, i) => ({ id: id(i + 10) }));
    let reads = 0;
    const rows = await readAllById(async (afterId, limit) => {
      const page = table
        .filter((r) => afterId === null || r.id > afterId)
        .sort((a, b) => a.id.localeCompare(b.id))
        .slice(0, limit);
      if (++reads === 1) table.push({ id: id(0) }); // e.g. an older clip approved
      return page;
    });
    assert.equal(rows.length, 2500);
    assert.equal(new Set(rows.map((r) => r.id)).size, 2500);
  });
});

describe("loadPeriodViews: as of a cutoff", () => {
  it("ignores snapshots taken after the campaign ended", async () => {
    const table = [
      snap("a", "2026-10-31T00:00:00.000Z", 100),
      snap("a", "2026-11-19T02:00:00.000Z", 700),
      snap("a", "2026-11-20T02:00:05.000Z", 5000), // the scan that ran just after it ended
    ];
    const out = await loadPeriodViews(
      fakeReader(table),
      [legacy("a")],
      "2026-11-20T02:00:00.000Z"
    );
    assert.deepEqual(out.get("a"), { now: 700, prev: 100 });
  });
});
