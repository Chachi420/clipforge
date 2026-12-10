/**
 * Per-clip view counts for closing a payout cycle.
 *
 * No framework imports: the snapshot read is injected, so this is testable
 * with node:test (tests/payout-views.test.ts). The close route supplies a
 * reader backed by the database client.
 *
 * Two facts about the table API shape this module:
 *  - a single read returns at most SNAPSHOT_PAGE_SIZE rows, so a read must be
 *    paged until a short page comes back, never trusted as complete;
 *  - a very long id list in one read fails, so ids are sent ID_CHUNK at a time.
 */

import { classifyFreshness } from "./clip-freshness.ts";

export const SNAPSHOT_PAGE_SIZE = 1000;
export const ID_CHUNK = 100;

export interface SnapshotRow {
  id: string;
  clip_id: string;
  scanned_at: string;
  views: number | null;
}

/**
 * Reads rows [from, to] (inclusive) of the snapshots for `clipIds`, ordered
 * `scanned_at` descending then `id` descending. The order must be total, or
 * rows that share a timestamp can be skipped or repeated across pages.
 */
export type SnapshotPageReader = (
  clipIds: string[],
  from: number,
  to: number
) => Promise<SnapshotRow[]>;

export interface PayableClip {
  id: string;
  /** Platform publish time; null when it was never read (legacy or unreadable). */
  postedAt: string | null;
  /**
   * True when the clip was submitted under the 24-hour freshness rule, so its
   * post date is at most 24 hours before submission. Legacy clips are false:
   * a date filled in for them later says nothing about when they were posted
   * relative to submission.
   */
  freshnessEnforced: boolean;
  /** When the clip was submitted (clips.submitted_at). */
  submittedAt: string;
}

export interface ClipPeriodViews {
  /** Latest snapshot's views (0 when the clip has no snapshots). */
  now: number;
  /** Views already accounted for before this cycle; see baseline rules below. */
  prev: number;
}

interface Seen {
  latest: { at: number; views: number } | null;
  atOrBeforeClose: { at: number; views: number } | null;
  earliest: { at: number; views: number } | null;
}

/**
 * Reads every row matching an id list: ids go out ID_CHUNK at a time, and
 * each chunk is paged until a short page comes back. `readPage` reads rows
 * [from, to] (inclusive) for one chunk and must use a total order if row
 * order matters to the caller. Any failure rejects (no partial results).
 */
export async function readInChunks<T>(
  ids: readonly string[],
  readPage: (chunk: string[], from: number, to: number) => Promise<T[]>
): Promise<T[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += ID_CHUNK) chunks.push(ids.slice(i, i + ID_CHUNK));
  const readChunk = async (chunk: string[]): Promise<T[]> => {
    const rows: T[] = [];
    for (let from = 0; ; from += SNAPSHOT_PAGE_SIZE) {
      const page = await readPage(chunk, from, from + SNAPSHOT_PAGE_SIZE - 1);
      rows.push(...page);
      if (page.length < SNAPSHOT_PAGE_SIZE) return rows;
    }
  };
  // ponytail: chunks run one after another to bound database load; add a small
  // concurrency limit if a close over many thousands of clips gets too slow.
  const rows: T[] = [];
  for (const chunk of chunks) rows.push(...(await readChunk(chunk)));
  return rows;
}

/**
 * Reads a whole table slice ordered by id, continuing after the last id seen.
 * Unlike offset paging, a row that appears or disappears while reading cannot
 * make another row come back twice or get skipped.
 */
export async function readAllById<T extends { id: string }>(
  readPage: (afterId: string | null, limit: number) => Promise<T[]>
): Promise<T[]> {
  const rows: T[] = [];
  let afterId: string | null = null;
  for (;;) {
    const page: T[] = await readPage(afterId, SNAPSHOT_PAGE_SIZE);
    rows.push(...page);
    if (page.length < SNAPSHOT_PAGE_SIZE) return rows;
    afterId = page[page.length - 1].id;
  }
}

/** True when the clip's post date is within the window before its submission. */
function isFreshSubmission(clip: PayableClip): boolean {
  if (!clip.freshnessEnforced || !clip.postedAt) return false;
  return classifyFreshness(new Date(clip.postedAt), new Date(clip.submittedAt)).status === "fresh";
}

/**
 * Baseline rules, per clip. A snapshot with 0 views counts as no reading at
 * all: a failed fetch is stored as 0, and using it as a baseline would pay
 * every earlier view.
 *  1. a snapshot taken at or before the previous close exists -> the latest
 *     such snapshot (the normal case after the first cycle);
 *  2. otherwise the clip was submitted under the freshness rule AND its post
 *     date is within 24 hours before submission -> 0, so everything it earned
 *     counts. A stale clip that was flagged and later unflagged fails this;
 *  3. otherwise (legacy or stale clip, or date not read yet) -> its earliest
 *     snapshot. Views from before the clip was submitted are never paid.
 * With no previous close at all, rule 1 never applies.
 *
 * Reader failures reject: a partial read would silently under- or over-pay.
 */
export async function loadPeriodViews(
  read: SnapshotPageReader,
  clips: readonly PayableClip[],
  prevCloseAt: string | null,
  /** Ignore snapshots taken after this (an ended campaign's end date). */
  asOf: string | null = null
): Promise<Map<string, ClipPeriodViews>> {
  const closeMs = prevCloseAt === null ? null : Date.parse(prevCloseAt);
  const asOfMs = asOf === null ? Infinity : Date.parse(asOf);
  const seen = new Map<string, Seen>();
  for (const c of clips) seen.set(c.id, { latest: null, atOrBeforeClose: null, earliest: null });

  const rows = await readInChunks(
    clips.map((c) => c.id),
    read
  );
  for (const row of rows) {
    const s = seen.get(row.clip_id);
    if (!s) continue;
    const point = { at: Date.parse(row.scanned_at), views: Number(row.views ?? 0) };
    if (point.views <= 0 || point.at > asOfMs) continue;
    // Rows arrive newest first, so on equal timestamps the first one seen
    // wins for "latest" and "at or before close"; strict comparisons keep it.
    if (!s.latest || point.at > s.latest.at) s.latest = point;
    if (closeMs !== null && point.at <= closeMs) {
      if (!s.atOrBeforeClose || point.at > s.atOrBeforeClose.at) s.atOrBeforeClose = point;
    }
    if (!s.earliest || point.at < s.earliest.at) s.earliest = point;
  }

  const out = new Map<string, ClipPeriodViews>();
  for (const clip of clips) {
    const s = seen.get(clip.id)!;
    const prev = s.atOrBeforeClose
      ? s.atOrBeforeClose.views
      : isFreshSubmission(clip)
        ? 0
        : (s.earliest?.views ?? 0);
    out.set(clip.id, { now: s.latest?.views ?? 0, prev });
  }
  return out;
}
