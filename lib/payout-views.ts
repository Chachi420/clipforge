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

/** A clip's first and last reading above 0; clips with none have no row. */
export interface ViewBounds {
  clip_id: string;
  latest: number;
  earliest: number;
}

/** Reads the bounds for up to SNAPSHOT_PAGE_SIZE clips, ignoring readings
 *  after `asOf` (clip_view_bounds, migration 039). */
export type ViewBoundsReader = (clipIds: string[], asOf: string | null) => Promise<ViewBounds[]>;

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
  /** Views already paid for (clips.paid_views); null when never paid. */
  paidViews: number | null;
}

export interface ClipPeriodViews {
  /** Latest snapshot's views (0 when the clip has no snapshots). */
  now: number;
  /** Views already accounted for before this cycle; see baseline rules below. */
  prev: number;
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
 * Where each clip starts counting:
 *  1. it has been paid for before -> the views already paid (clips.paid_views).
 *     When it was approved, or how many closes passed first, does not matter;
 *  2. never paid, submitted under the freshness rule with a post date within
 *     24 hours before submission -> 0, so everything it earned counts;
 *  3. never paid otherwise (legacy or stale clip, or date not read) -> its
 *     earliest snapshot. Views from before submission are never paid.
 * A snapshot with 0 views counts as no reading at all: a failed fetch is
 * stored as 0, and starting from it would pay every earlier view.
 *
 * Reader failures reject: a partial read would silently under- or over-pay.
 */
export async function loadPeriodViews(
  read: ViewBoundsReader,
  clips: readonly PayableClip[],
  /** Ignore snapshots taken after this (an ended campaign's cutoff). */
  asOf: string | null = null
): Promise<Map<string, ClipPeriodViews>> {
  const bounds = new Map<string, ViewBounds>();
  for (let i = 0; i < clips.length; i += SNAPSHOT_PAGE_SIZE) {
    const ids = clips.slice(i, i + SNAPSHOT_PAGE_SIZE).map((c) => c.id);
    for (const row of await read(ids, asOf)) bounds.set(row.clip_id, row);
  }

  const out = new Map<string, ClipPeriodViews>();
  for (const clip of clips) {
    const seen = bounds.get(clip.id);
    const prev = clip.paidViews ?? (isFreshSubmission(clip) ? 0 : Number(seen?.earliest ?? 0));
    out.set(clip.id, { now: Number(seen?.latest ?? 0), prev });
  }
  return out;
}
