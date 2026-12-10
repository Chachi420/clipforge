/** What the monthly close does with one campaign (lib/payout-plan.ts). */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { planClose, type PlanInput } from "../lib/payout-plan.ts";

const NOW = "2026-12-01T03:00:00.000Z";
const ENDED = "2026-11-20T02:00:00.000Z";
// a scan running as the campaign ended still counts
const ENDED_CUTOFF = "2026-11-20T02:15:00.000Z";

const base: PlanInput = {
  status: "active",
  endedAt: null,
  latestCycle: { status: "live", periodEnd: "2026-11-30", snapshotAt: null },
  hasTrackingClips: true,
  pendingReviewClips: 0,
  now: NOW,
};

describe("planClose: running campaign", () => {
  it("closes a finished month as of now and opens the next", () => {
    assert.deepEqual(planClose(base), { kind: "close", cutoff: NOW, openNext: true, createCycle: false });
  });

  it("waits while the month is still running", () => {
    const plan = planClose({ ...base, latestCycle: { status: "live", periodEnd: "2026-12-31", snapshotAt: null } });
    assert.equal(plan.kind, "skip");
  });

  it("only starts the first cycle when there is none", () => {
    assert.deepEqual(planClose({ ...base, latestCycle: null }), { kind: "bootstrap" });
  });
});

describe("planClose: ended campaign", () => {
  const ended: PlanInput = { ...base, status: "paused", endedAt: ENDED };

  it("closes the open cycle as of just after the end date and opens nothing", () => {
    assert.deepEqual(planClose(ended), { kind: "close", cutoff: ENDED_CUTOFF, openNext: false, createCycle: false });
  });

  it("does not wait for the month to finish", () => {
    const plan = planClose({ ...ended, latestCycle: { status: "live", periodEnd: "2026-12-31", snapshotAt: null } });
    assert.equal(plan.kind, "close");
  });

  it("treats a campaign shown as Ended the same way", () => {
    assert.equal(planClose({ ...ended, status: "private" }).kind, "close");
  });

  it("pays a campaign that ended before it ever had a cycle", () => {
    assert.deepEqual(planClose({ ...ended, latestCycle: null }), {
      kind: "close",
      cutoff: ENDED_CUTOFF,
      openNext: false,
      createCycle: true,
    });
  });

  it("does nothing once the end date has been closed", () => {
    const plan = planClose({
      ...ended,
      latestCycle: { status: "awaiting_mark_paid", periodEnd: "2026-11-30", snapshotAt: ENDED },
    });
    assert.equal(plan.kind, "skip");
  });

  it("closes the stretch after the last close, if it ended later", () => {
    const plan = planClose({
      ...ended,
      latestCycle: { status: "paid", periodEnd: "2026-10-31", snapshotAt: "2026-11-01T03:00:00+00:00" },
    });
    assert.deepEqual(plan, { kind: "close", cutoff: ENDED_CUTOFF, openNext: false, createCycle: true });
  });

  it("creates no empty cycle for a campaign with no clips", () => {
    assert.equal(planClose({ ...ended, latestCycle: null, hasTrackingClips: false }).kind, "skip");
  });

  it("does not guess when the end date is unknown", () => {
    assert.equal(planClose({ ...ended, endedAt: null }).kind, "skip");
  });

  it("never counts past now when it ended moments ago", () => {
    const plan = planClose({ ...ended, endedAt: "2026-12-01T02:55:00.000Z" });
    assert.equal(plan.kind === "close" && plan.cutoff, NOW);
  });

  it("waits while clips are still in review, and says it needs attention", () => {
    assert.deepEqual(planClose({ ...ended, pendingReviewClips: 2 }), {
      kind: "skip",
      reason: "ended, but 2 clip(s) are still in review: approve or reject them to pay this campaign",
      needsAttention: true,
    });
  });

  it("waits for review even when no clip is approved yet", () => {
    const plan = planClose({ ...ended, pendingReviewClips: 1, hasTrackingClips: false, latestCycle: null });
    assert.equal(plan.kind === "skip" && plan.needsAttention, true);
  });

  it("flags an unknown end date only when there are clips to pay", () => {
    const withClips = planClose({ ...ended, endedAt: null });
    const without = planClose({ ...ended, endedAt: null, hasTrackingClips: false });
    assert.equal(withClips.kind === "skip" && withClips.needsAttention, true);
    assert.equal(without.kind === "skip" && without.needsAttention, false);
  });
});
