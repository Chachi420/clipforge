/**
 * The 24-hour freshness rule: a post counts only if it was published no more
 * than 24 h before the clipper submitted it. Everything here is pure (no I/O)
 * so the rule can be tested against every boundary.
 *
 * `submittedAt` must be the server clock, never a client-supplied time.
 */

export const FRESHNESS_WINDOW_MS = 24 * 60 * 60 * 1000;
/** Platform and server clocks drift; a post "published" a few minutes after we saw it is still fine. */
export const CLOCK_SKEW_GRACE_MS = 5 * 60 * 1000;
/** Earlier than any of the supported platforms: a date before this is a bad field, not a real post. */
const EARLIEST_PLAUSIBLE_MS = Date.UTC(2005, 0, 1);

export type FreshnessStatus = "fresh" | "stale" | "future" | "unknown";

export interface Freshness {
  status: FreshnessStatus;
  /** submittedAt - postedAt in ms (negative = post dated after submission); null when unknown. */
  ageMs: number | null;
}

export function classifyFreshness(postedAt: Date | null, submittedAt: Date): Freshness {
  if (!postedAt || Number.isNaN(postedAt.getTime())) return { status: "unknown", ageMs: null };
  const ageMs = submittedAt.getTime() - postedAt.getTime();
  if (ageMs < -CLOCK_SKEW_GRACE_MS) return { status: "future", ageMs };
  if (ageMs > FRESHNESS_WINDOW_MS) return { status: "stale", ageMs };
  return { status: "fresh", ageMs };
}

/**
 * Turn whatever a platform returned (ISO string, epoch seconds, epoch ms)
 * into a Date. Anything missing, unparseable or implausible is "unknown"
 * (null), never a guess.
 */
export function parsePostedAt(raw: unknown): Date | null {
  let ms: number;
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return null;
    ms = raw < 1e12 ? raw * 1000 : raw; // 1e12 ms is 2001; 1e12 s is the year 33658
  } else if (typeof raw === "string") {
    ms = Date.parse(raw);
  } else {
    return null;
  }
  if (!Number.isFinite(ms) || ms < EARLIEST_PLAUSIBLE_MS) return null;
  return new Date(ms);
}

const WITHIN_WINDOW = "Only posts published within 24 hours of submitting count.";

/** The message shown to the clipper when an upload is refused, or null when it may proceed. */
export function freshnessRejection(f: Freshness): string | null {
  if (f.status === "future") {
    return "This post's publish time is in the future. Scheduled posts can't be accepted; submit it once it's live.";
  }
  if (f.status !== "stale" || f.ageMs === null) return null;
  // Round hours up so a post just over the limit never reads "24 hours old".
  const hours = Math.ceil(f.ageMs / (60 * 60 * 1000));
  const age = hours < 48 ? `${hours} hours` : `${Math.floor(hours / 24)} days`;
  return `This post is ${age} old. ${WITHIN_WINDOW}`;
}

export interface BackfillPatch {
  posted_at: string;
  tracking_status?: "flagged";
  review_note?: string;
}

/**
 * For clips that were submitted before we recorded posted_at: what the scan
 * should write once the platform reports a publish time. Posts that broke the
 * rule are flagged (hidden from earnings until an admin looks), but only if the
 * clip was submitted while the rule applied (`enforced`). Clips that predate
 * the rule just get their posted_at recorded: they were never subject to it,
 * so they are never flagged or clawed back.
 */
export function backfillPatch(postedAt: Date | null, submittedAt: Date, enforced = true): BackfillPatch | null {
  const f = classifyFreshness(postedAt, submittedAt);
  if (f.status === "unknown" || !postedAt) return null;
  const patch: BackfillPatch = { posted_at: postedAt.toISOString() };
  if (!enforced) return patch;
  if (f.status === "stale") {
    return { ...patch, tracking_status: "flagged", review_note: "post older than 24h at submission" };
  }
  if (f.status === "future") {
    return { ...patch, tracking_status: "flagged", review_note: "post date is after submission" };
  }
  return patch;
}

export interface BackfillRow {
  id: string;
  /** clips.submitted_at as stored (ISO). */
  submitted_at: string;
  /** clips.freshness_enforced: false for clips submitted before the rule existed. */
  freshness_enforced: boolean;
  /** Whatever the platform returned for the publish time (unparsed). */
  platformPostedAt: unknown;
}

/**
 * Apply backfillPatch to each clip, one update per clip that has a usable
 * date. A failed write is reported and the rest still run.
 * `db` is a service-role Supabase client (kept structural so tests can fake it).
 */
export async function applyBackfill(
  db: { from: (table: string) => any },
  rows: BackfillRow[]
): Promise<{ backfilled: number; flagged: number; errors: string[] }> {
  const out = { backfilled: 0, flagged: 0, errors: [] as string[] };
  for (const r of rows) {
    const patch = backfillPatch(parsePostedAt(r.platformPostedAt), new Date(r.submitted_at), r.freshness_enforced);
    if (!patch) continue;
    // The scan reads clips minutes before it writes (platform calls in between).
    // Guard so an admin's rejection/unflag in that window is never overwritten.
    const { error } = await db
      .from("clips")
      .update(patch)
      .eq("id", r.id)
      .eq("tracking_status", "tracking")
      .is("posted_at", null);
    if (error) {
      out.errors.push(`clip ${r.id}: ${error.message}`);
      continue;
    }
    out.backfilled += 1;
    if (patch.tracking_status === "flagged") out.flagged += 1;
  }
  return out;
}
