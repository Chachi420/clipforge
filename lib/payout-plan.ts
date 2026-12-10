/**
 * What the monthly close does with one campaign.
 *
 * A running campaign is closed once its month is over. An ended one (paused,
 * or shown as "Ended") gets one last close that counts views up to the day it
 * ended, without waiting for the month, and no further cycle.
 */

export interface PlanInput {
  status: string;
  /** campaigns.ended_at (migration 032): when it stopped being active. */
  endedAt: string | null;
  /** Highest-numbered cycle, if any. */
  latestCycle: { status: string; periodEnd: string; snapshotAt: string | null } | null;
  /** Only read for ended campaigns, to avoid creating empty cycles. */
  hasTrackingClips: boolean;
  /** Only read for ended campaigns: clips an admin has not decided on. */
  pendingReviewClips: number;
  now: string;
}

export type ClosePlan =
  | { kind: "skip"; reason: string; needsAttention?: boolean }
  | { kind: "bootstrap" }
  | {
      kind: "close";
      /** Views and the cycle's snapshot_at are as of this instant. */
      cutoff: string;
      openNext: boolean;
      /** No live cycle to close: one has to be created first. */
      createCycle: boolean;
    };

// The scan that runs out a campaign's last day ends the campaign first and
// stores its view counts seconds later; they belong to that day.
const END_GRACE_MS = 15 * 60 * 1000;

export function planClose(input: PlanInput): ClosePlan {
  const { status, endedAt, latestCycle, now } = input;
  const live = latestCycle?.status === "live";

  if (status === "active") {
    if (!live) return { kind: "bootstrap" };
    if (latestCycle!.periodEnd >= now.slice(0, 10)) {
      return { kind: "skip", reason: `cycle live until ${latestCycle!.periodEnd}` };
    }
    return { kind: "close", cutoff: now, openNext: true, createCycle: false };
  }

  const { pendingReviewClips, hasTrackingClips } = input;
  if (!endedAt) {
    return {
      kind: "skip",
      reason: "ended campaign with no ended_at date: set it to pay this campaign",
      needsAttention: hasTrackingClips || pendingReviewClips > 0,
    };
  }
  const closedAt = latestCycle?.snapshotAt;
  if (!live && closedAt && Date.parse(endedAt) <= Date.parse(closedAt)) {
    return { kind: "skip", reason: "already closed up to its end date" };
  }
  // The final close is the only one, so it waits for every decision.
  if (pendingReviewClips > 0) {
    return {
      kind: "skip",
      reason: `ended, but ${pendingReviewClips} clip(s) are still in review: approve or reject them to pay this campaign`,
      needsAttention: true,
    };
  }
  if (!live && !hasTrackingClips) return { kind: "skip", reason: "ended with no clips to pay" };
  const cutoff = new Date(Math.min(Date.parse(endedAt) + END_GRACE_MS, Date.parse(now))).toISOString();
  return { kind: "close", cutoff, openNext: false, createCycle: !live };
}
