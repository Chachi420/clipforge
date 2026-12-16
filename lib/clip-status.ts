import type { TrackingStatus } from "./types";

/** How a clip's status reads to its clipper, everywhere on the dashboard. */
export const CLIP_STATUS: Record<TrackingStatus, { label: string; tone: "success" | "warning" | "error" | "default" }> = {
  pending_review: { label: "In review", tone: "warning" },
  tracking: { label: "Approved", tone: "success" },
  flagged: { label: "Flagged", tone: "error" },
  not_tracking: { label: "Not approved", tone: "default" },
};

/** Clips an admin approved at some point. Anyone can submit any public post, so
 *  views on clips in review or turned down never reach a brand's numbers.
 *  Flagged clips stay: their earlier views may already have been paid. */
export const APPROVED_STATUSES: TrackingStatus[] = ["tracking", "flagged"];

export const isApproved = (status: string): boolean => (APPROVED_STATUSES as string[]).includes(status);

/** Shown after submitting, on the website and in Discord. */
export const reviewPromise = (count: number) =>
  `Our team will review and verify ${count === 1 ? "it" : "them"} within 24 hours. Views start counting once approved.`;

/** The reason box for a clip that isn't earning, or null when there's nothing to explain. */
export function reviewReason(status: TrackingStatus, note: string | null | undefined): { title: string; body: string } | null {
  if (status === "flagged") {
    return { title: "Flagged: not counted for pay", body: note || "Our team is checking this clip. Contact support if you have questions." };
  }
  if (status === "not_tracking" && note) return { title: "Why it wasn't approved", body: note };
  return null;
}

/** A flag stops a clipper's pay, so it always needs a reason they can read. */
export function requireFlagReason(note: string | null | undefined): string {
  const reason = note?.trim();
  if (!reason) throw new Error("Add a reason for the flag. The clipper will see it.");
  return reason;
}
