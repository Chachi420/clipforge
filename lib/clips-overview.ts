/**
 * What the Clips page works out from a clipper's clips: totals, counts per
 * status, the header line, the flagged notice and the row notes. Plain module
 * (no framework imports) so tests/ can load it.
 */
import { APPROVED_STATUSES, CLIP_STATUS } from "./clip-status.ts";
import type { Clip, Platform, TrackingStatus } from "./types.ts";

/** Every clip is reviewed within this long; past it the clipper is told to ask. */
export const REVIEW_LATE_MS = 24 * 60 * 60 * 1000;

const PLATFORM_ORDER: Platform[] = ["tiktok", "instagram", "youtube", "x"];
const STATUSES = Object.keys(CLIP_STATUS) as TrackingStatus[];

export interface ClipsSummary {
  /** Approved and flagged clips: the ones that count. */
  approved: number;
  /** Views on approved and flagged clips. A clip in review or turned down is not counted anywhere. */
  countedViews: number;
  likesAndComments: number;
  byStatus: Record<TrackingStatus, number>;
  /** Only the platforms this clipper has posted on. */
  platforms: Platform[];
}

export function summarizeClips(clips: readonly Clip[]): ClipsSummary {
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<TrackingStatus, number>;
  let countedViews = 0;
  let likesAndComments = 0;
  const used = new Set<Platform>();
  for (const c of clips) {
    byStatus[c.trackingStatus] += 1;
    used.add(c.platform);
    if (APPROVED_STATUSES.includes(c.trackingStatus)) {
      countedViews += c.views;
      likesAndComments += c.likes + c.comments;
    }
  }
  return {
    approved: APPROVED_STATUSES.reduce((n, s) => n + byStatus[s], 0),
    countedViews,
    likesAndComments,
    byStatus,
    platforms: PLATFORM_ORDER.filter((p) => used.has(p)),
  };
}

/** True when a clip has waited in review for more than 24 hours. */
export function reviewIsLate(clips: readonly Clip[], now: number): boolean {
  return clips.some((c) => c.trackingStatus === "pending_review" && now - Date.parse(c.submittedAt) > REVIEW_LATE_MS);
}

/** The line under the page title: what is waiting, or that a wait is too long. */
export function clipsHeaderLine(clips: readonly Clip[] | null, now: number): string {
  if (!clips) return "We couldn't load your clips.";
  if (clips.length === 0) return "Your clips and the accounts you post from";
  const waiting = clips.filter((c) => c.trackingStatus === "pending_review");
  if (waiting.length === 0) return "Nothing in review.";
  if (reviewIsLate(clips, now)) return "A clip has waited over 24 hours for review. Ask support.";
  return `${waiting.length} ${waiting.length === 1 ? "clip" : "clips"} in review. We check within 24 hours.`;
}

/** The red line above the page: one flagged clip opens it, several show only the flagged ones. */
export function flaggedNotice(clips: readonly Clip[]): { count: number; href: string } | null {
  const flagged = clips.filter((c) => c.trackingStatus === "flagged");
  if (flagged.length === 0) return null;
  const href = flagged.length === 1 ? `/dashboard/clips?clip=${flagged[0].id}` : "/dashboard/clips?status=flagged";
  return { count: flagged.length, href };
}

/** `?status=` from the URL, trusted for nothing: unknown words are dropped. */
export function parseStatuses(param: string | string[] | undefined): TrackingStatus[] {
  if (typeof param !== "string") return [];
  return param.split(",").filter((s): s is TrackingStatus => (STATUSES as string[]).includes(s));
}

/** With fewer clips than this, search and filters are only in the way. */
const FILTERS_FROM = 6;

/** A filter that is on must stay clearable, however few clips are left. */
export function showFilters(clipCount: number, filtersActive: boolean): boolean {
  return clipCount >= FILTERS_FROM || filtersActive;
}

/** The search box matches the account or the campaign. */
export function matchesQuery(clip: Clip, campaignName: string | undefined, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return clip.accountHandle.toLowerCase().includes(q) || (campaignName ?? "").toLowerCase().includes(q);
}

/** The saved reason, shown in the row of a clip that is flagged or not approved. */
export function clipRowNotes(clips: readonly Clip[]): Record<string, string> {
  const notes: Record<string, string> = {};
  for (const c of clips) {
    if (!c.reviewNote) continue;
    if (c.trackingStatus === "flagged") notes[c.id] = `Not counted for pay. ${c.reviewNote}`;
    else if (c.trackingStatus === "not_tracking") notes[c.id] = c.reviewNote;
  }
  return notes;
}
