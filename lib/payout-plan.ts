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
  now: string;
}

export type ClosePlan =
  | { kind: "skip"; reason: string }
  | { kind: "bootstrap" }
  | {
      kind: "close";
      /** Views and the cycle's snapshot_at are as of this instant. */
      cutoff: string;
      openNext: boolean;
      /** No live cycle to close: one has to be created first. */
      createCycle: boolean;
    };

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

  if (!endedAt) return { kind: "skip", reason: "ended campaign with no ended_at date" };
  const final = { kind: "close", cutoff: endedAt, openNext: false } as const;
  if (live) return { ...final, createCycle: false };
  const closedAt = latestCycle?.snapshotAt;
  if (closedAt && Date.parse(endedAt) <= Date.parse(closedAt)) {
    return { kind: "skip", reason: "already closed up to its end date" };
  }
  if (!input.hasTrackingClips) return { kind: "skip", reason: "ended with no clips to pay" };
  return { ...final, createCycle: true };
}
