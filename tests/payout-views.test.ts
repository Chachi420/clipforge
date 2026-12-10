/**
 * Per-clip period views for the payout close (lib/payout-views.ts).
 *
 * The seam is loadPeriodViews(): it is handed a snapshot reader and the
 * clips being paid, and returns each clip's latest and baseline view count.
 * The fake reader below behaves like the real table API: rows come back
 * newest first, a read returns at most 1000 rows, and a read with a very
 * long id list fails. Expected values are hand-worked, not recomputed.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  loadPeriodViews,
  readInChunks,
  readAllById,
  SNAPSHOT_PAGE_SIZE,
  ID_CHUNK,
  type SnapshotRow,
  type SnapshotPageReader,
} from "../lib/payout-views.ts";

const ROW_CAP = 1000;
const MAX_IDS_PER_READ = 150;

function fakeReader(table: SnapshotRow[]): SnapshotPageReader & { calls: number } {
  const read = (async (clipIds: string[], from: number, to: number) => {
    read.calls += 1;
    if (clipIds.length > MAX_IDS_PER_READ) throw new Error("id list too long");
    const wanted = new Set(clipIds);
    const rows = table
      .filter((r) => wanted.has(r.clip_id))
      .sort((a, b) =>
        a.scanned_at === b.scanned_at
          ? b.id.localeCompare(a.id)
          : b.scanned_at.localeCompare(a.scanned_at)
      );
    return rows.slice(from, Math.min(to + 1, from + ROW_CAP));
  }) as SnapshotPageReader & { calls: number };
  read.calls = 0;
  return read;
}

let seq = 0;
function snap(clip_id: string, scanned_at: string, views: number): SnapshotRow {
  seq += 1;
  return { id: `s${String(seq).padStart(8, "0")}`, clip_id, scanned_at, views };
}

const PREV_CLOSE = "2026-11-01T03:00:00.000Z";

describe("loadPeriodViews: baseline", () => {
  it("uses the latest snapshot at or before the previous close", async () => {
    const table = [
      snap("a", "2026-10-20T00:00:00.000Z", 100),
      snap("a", "2026-10-31T12:00:00.000Z", 400),
      snap("a", "2026-11-05T00:00:00.000Z", 900),
      snap("a", "2026-11-20T00:00:00.000Z", 1500),
    ];
    const out = await loadPeriodViews(fakeReader(table), [{ id: "a", postedAt: null, freshnessEnforced: false, submittedAt: "2026-11-14T10:00:00.000Z" }], PREV_CLOSE);
    assert.deepEqual(out.get("a"), { now: 1500, prev: 400 });
  });

  it("legacy clip (no post date) with nothing before the close starts from its earliest snapshot", async () => {
    const table = [
      snap("a", "2026-11-14T10:00:00.000Z", 5000), // upload-time snapshot
      snap("a", "2026-11-20T00:00:00.000Z", 7000),
      snap("a", "2026-11-28T00:00:00.000Z", 9000),
    ];
    const out = await loadPeriodViews(fakeReader(table), [{ id: "a", postedAt: null, freshnessEnforced: false, submittedAt: "2026-11-14T10:00:00.000Z" }], PREV_CLOSE);
    assert.deepEqual(out.get("a"), { now: 9000, prev: 5000 });
  });

  it("fresh clip (post date set) with nothing before the close starts from zero", async () => {
    const table = [
      snap("a", "2026-11-14T10:00:00.000Z", 5000),
      snap("a", "2026-11-28T00:00:00.000Z", 9000),
    ];
    const out = await loadPeriodViews(
      fakeReader(table),
      [{ id: "a", postedAt: "2026-11-14T04:00:00.000Z", freshnessEnforced: true, submittedAt: "2026-11-14T10:00:00.000Z" }],
      PREV_CLOSE
    );
    assert.deepEqual(out.get("a"), { now: 9000, prev: 0 });
  });

  it("applies the same rules on the first close ever (no previous close)", async () => {
    const table = [
      snap("legacy", "2026-11-14T10:00:00.000Z", 5000),
      snap("legacy", "2026-11-28T00:00:00.000Z", 9000),
      snap("fresh", "2026-11-14T10:00:00.000Z", 300),
      snap("fresh", "2026-11-28T00:00:00.000Z", 800),
    ];
    const out = await loadPeriodViews(
      fakeReader(table),
      [
        { id: "legacy", postedAt: null, freshnessEnforced: false, submittedAt: "2026-11-14T10:00:00.000Z" },
        { id: "fresh", postedAt: "2026-11-14T08:00:00.000Z", freshnessEnforced: true, submittedAt: "2026-11-14T10:00:00.000Z" },
      ],
      null
    );
    assert.deepEqual(out.get("legacy"), { now: 9000, prev: 5000 });
    assert.deepEqual(out.get("fresh"), { now: 800, prev: 0 });
  });

  it("a snapshot before the close beats the post date", async () => {
    const table = [
      snap("a", "2026-10-30T00:00:00.000Z", 250),
      snap("a", "2026-11-20T00:00:00.000Z", 1000),
    ];
    const out = await loadPeriodViews(
      fakeReader(table),
      [{ id: "a", postedAt: "2026-10-29T00:00:00.000Z", freshnessEnforced: true, submittedAt: "2026-11-14T10:00:00.000Z" }],
      PREV_CLOSE
    );
    assert.deepEqual(out.get("a"), { now: 1000, prev: 250 });
  });

  it("a post date alone is not enough: a legacy clip whose date was backfilled later still starts from its earliest snapshot", async () => {
    const table = [
      snap("a", "2026-11-14T10:00:00.000Z", 5000),
      snap("a", "2026-11-28T00:00:00.000Z", 9000),
    ];
    const out = await loadPeriodViews(
      fakeReader(table),
      [{ id: "a", postedAt: "2026-09-01T00:00:00.000Z", freshnessEnforced: false, submittedAt: "2026-11-14T10:00:00.000Z" }],
      PREV_CLOSE
    );
    assert.deepEqual(out.get("a"), { now: 9000, prev: 5000 });
  });

  it("an enforced clip whose date is still unknown starts from its earliest snapshot", async () => {
    const table = [
      snap("a", "2026-11-14T10:00:00.000Z", 5000),
      snap("a", "2026-11-28T00:00:00.000Z", 9000),
    ];
    const out = await loadPeriodViews(
      fakeReader(table),
      [{ id: "a", postedAt: null, freshnessEnforced: true, submittedAt: "2026-11-14T10:00:00.000Z" }],
      PREV_CLOSE
    );
    assert.deepEqual(out.get("a"), { now: 9000, prev: 5000 });
  });

  it("a stale clip (e.g. flagged, then unflagged) does not get the zero baseline", async () => {
    const table = [
      snap("a", "2026-11-14T10:00:00.000Z", 5000),
      snap("a", "2026-11-28T00:00:00.000Z", 9000),
    ];
    const out = await loadPeriodViews(
      fakeReader(table),
      [{ id: "a", postedAt: "2026-11-01T00:00:00.000Z", freshnessEnforced: true, submittedAt: "2026-11-14T10:00:00.000Z" }],
      PREV_CLOSE
    );
    assert.deepEqual(out.get("a"), { now: 9000, prev: 5000 });
  });

  it("a 0-view reading is ignored when picking the earliest snapshot", async () => {
    const table = [
      snap("a", "2026-11-14T10:00:00.000Z", 0), // failed fetch at upload
      snap("a", "2026-11-15T00:00:00.000Z", 40000),
      snap("a", "2026-11-28T00:00:00.000Z", 41000),
    ];
    const out = await loadPeriodViews(
      fakeReader(table),
      [{ id: "a", postedAt: null, freshnessEnforced: false, submittedAt: "2026-11-14T10:00:00.000Z" }],
      PREV_CLOSE
    );
    assert.deepEqual(out.get("a"), { now: 41000, prev: 40000 });
  });

  it("a 0-view reading is ignored just before the previous close and as the latest", async () => {
    const table = [
      snap("a", "2026-10-20T00:00:00.000Z", 7000),
      snap("a", "2026-10-31T00:00:00.000Z", 0),
      snap("a", "2026-11-20T00:00:00.000Z", 9000),
      snap("a", "2026-11-30T00:00:00.000Z", 0),
    ];
    const out = await loadPeriodViews(
      fakeReader(table),
      [{ id: "a", postedAt: null, freshnessEnforced: false, submittedAt: "2026-10-19T00:00:00.000Z" }],
      PREV_CLOSE
    );
    assert.deepEqual(out.get("a"), { now: 9000, prev: 7000 });
  });

  it("a clip with no snapshots has zero views both ends", async () => {
    const out = await loadPeriodViews(fakeReader([]), [{ id: "a", postedAt: null, freshnessEnforced: false, submittedAt: "2026-11-14T10:00:00.000Z" }], PREV_CLOSE);
    assert.deepEqual(out.get("a"), { now: 0, prev: 0 });
  });
});

describe("loadPeriodViews: reads past the row cap", () => {
  it("finds the baseline when it sits beyond the first 1000 rows", async () => {
    // 1,500 snapshots, one per minute, views = minute index * 10. The
    // baseline is in the OLDEST region, which a single capped newest-first
    // read never reaches.
    const start = Date.parse("2026-10-31T10:00:00.000Z");
    const table: SnapshotRow[] = [];
    for (let i = 0; i < 1500; i++) {
      table.push(snap("a", new Date(start + i * 60_000).toISOString(), i * 10));
    }
    // Close at 11:40 = minute 100, so the baseline row (views 1000) is among
    // the oldest 100 of 1,500; the newest 1,000 rows start at minute 500.
    const out = await loadPeriodViews(
      fakeReader(table),
      [{ id: "a", postedAt: null, freshnessEnforced: false, submittedAt: "2026-11-14T10:00:00.000Z" }],
      "2026-10-31T11:40:00.000Z"
    );
    assert.deepEqual(out.get("a"), { now: 14990, prev: 1000 });
  });

  it("legacy earliest-snapshot baseline survives more than 1000 later rows", async () => {
    const start = Date.parse("2026-11-14T00:00:00.000Z");
    const table: SnapshotRow[] = [];
    for (let i = 0; i < 1200; i++) {
      table.push(snap("a", new Date(start + i * 60_000).toISOString(), 5000 + i));
    }
    const out = await loadPeriodViews(fakeReader(table), [{ id: "a", postedAt: null, freshnessEnforced: false, submittedAt: "2026-11-14T10:00:00.000Z" }], PREV_CLOSE);
    assert.deepEqual(out.get("a"), { now: 6199, prev: 5000 });
  });

  it("does not skip or repeat rows that share a timestamp across a page boundary", async () => {
    // 1,000 identical timestamps for clip "a" fill page one exactly; clip
    // "b"'s only row ties with them. It is created first, so its id is the
    // lowest and it sorts last: page two.
    const same = "2026-11-10T00:00:00.000Z";
    const table: SnapshotRow[] = [snap("b", same, 777)];
    for (let i = 0; i < SNAPSHOT_PAGE_SIZE; i++) table.push(snap("a", same, i));
    const out = await loadPeriodViews(
      fakeReader(table),
      [
        { id: "a", postedAt: null, freshnessEnforced: false, submittedAt: "2026-11-14T10:00:00.000Z" },
        { id: "b", postedAt: null, freshnessEnforced: false, submittedAt: "2026-11-14T10:00:00.000Z" },
      ],
      PREV_CLOSE
    );
    assert.equal(out.get("b")?.now, 777);
  });
});

describe("loadPeriodViews: id list chunking", () => {
  it("never sends more than ID_CHUNK ids per read and still covers every clip", async () => {
    const clips = Array.from({ length: 250 }, (_, i) => ({ id: `c${i}`, postedAt: null, freshnessEnforced: false, submittedAt: "2026-11-14T10:00:00.000Z" }));
    const table = clips.flatMap((c, i) => [
      snap(c.id, "2026-11-14T10:00:00.000Z", 100 + i),
      snap(c.id, "2026-11-28T00:00:00.000Z", 200 + i),
    ]);
    const out = await loadPeriodViews(fakeReader(table), clips, PREV_CLOSE);
    assert.equal(out.size, 250);
    assert.deepEqual(out.get("c0"), { now: 200, prev: 100 });
    assert.deepEqual(out.get("c249"), { now: 449, prev: 349 });
    assert.ok(ID_CHUNK <= MAX_IDS_PER_READ);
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
      { id: "a", postedAt: null, freshnessEnforced: false, submittedAt: "2026-11-14T10:00:00.000Z" },
      { id: "b", postedAt: "2026-11-14T08:00:00.000Z", freshnessEnforced: true, submittedAt: "2026-11-14T10:00:00.000Z" },
    ];
    const first = await loadPeriodViews(fakeReader(table), clips, PREV_CLOSE);
    const second = await loadPeriodViews(fakeReader(table), clips, PREV_CLOSE);
    assert.deepEqual([...first], [...second]);
  });

  it("surfaces a reader failure instead of returning partial views", async () => {
    const failing: SnapshotPageReader = async () => {
      throw new Error("snapshots fetch failed: boom");
    };
    await assert.rejects(
      loadPeriodViews(failing, [{ id: "a", postedAt: null, freshnessEnforced: false, submittedAt: "2026-11-14T10:00:00.000Z" }], PREV_CLOSE),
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
      [{ id: "a", postedAt: null, freshnessEnforced: false, submittedAt: "2026-10-30T00:00:00.000Z" }],
      PREV_CLOSE,
      "2026-11-20T02:00:00.000Z"
    );
    assert.deepEqual(out.get("a"), { now: 700, prev: 100 });
  });
});
