/** How payout rows become the requests, totals and CSV on the Payments page. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { payoutCsv, summarizePayouts } from "../lib/payout-history.ts";
import type { Payout } from "../lib/types.ts";

const SENT = "2026-12-14T10:00:00.123456+00:00";
const NOW = Date.parse("2026-12-14T12:00:00Z");
const HOUR = 3_600_000;

const row = (over: Partial<Payout> = {}): Payout => ({
  id: "p1", campaignId: "c1", campaignName: "Wondeed", status: "pending", requestedAt: SENT,
  amount: 3.12, views: 130_000, clips: 2, method: "upi", address: "kiri@okbank", ...over,
});

describe("summarizePayouts", () => {
  it("puts the campaigns of one request together", () => {
    const { requests } = summarizePayouts([row(), row({ id: "p2", amount: 11.4 })], NOW);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].amount, 14.52);
    assert.equal(requests[0].payouts.length, 2);
    assert.equal(requests[0].address, "kiri@okbank");
  });

  it("keeps requests sent a microsecond apart separate", () => {
    const { requests } = summarizePayouts([row(), row({ requestedAt: "2026-12-14T10:00:00.123457+00:00" })], NOW);
    assert.equal(requests.length, 2);
  });

  it("is partly paid while only some campaigns are paid, and counts each amount by its own status", () => {
    const s = summarizePayouts([row(), row({ id: "p2", amount: 11.4, status: "paid" })], NOW);
    assert.equal(s.requests[0].status, "partly_paid");
    assert.equal(s.requested, 3.12);
    assert.equal(s.paid, 11.4);
    assert.equal(s.open?.count, 1);
  });

  it("has nothing open once everything is paid", () => {
    const s = summarizePayouts([row({ status: "paid" })], NOW);
    assert.equal(s.requests[0].status, "paid");
    assert.equal(s.open, null);
    assert.equal(s.requested, 0);
  });

  it("adds cents without drifting", () => {
    const s = summarizePayouts([row({ amount: 0.1 }), row({ amount: 0.2 })], NOW);
    assert.equal(s.requested, 0.3);
  });

  it("is late only after 24 hours, going by the oldest open request", () => {
    const sent = Date.parse(SENT);
    const open = (now: number) => summarizePayouts([row({ requestedAt: new Date(now).toISOString() }), row()], now).open;
    assert.equal(open(sent + 24 * HOUR)?.late, false);
    assert.equal(open(sent + 24 * HOUR + 1)?.late, true);
    assert.equal(Date.parse(open(sent)!.dueAt), sent + 24 * HOUR);
  });

  it("handles no payouts", () => {
    assert.deepEqual(summarizePayouts([], NOW), { requests: [], requested: 0, paid: 0, open: null });
  });
});

describe("payoutCsv", () => {
  it("has one line per campaign with its real views and clips", () => {
    const [, line] = payoutCsv([row({ status: "paid" })]).split("\r\n");
    assert.equal(line, '"2026-12-14","Wondeed","Paid","130000","2","UPI","kiri@okbank","3.12"');
  });

  it("stops campaign names and addresses running as spreadsheet formulas", () => {
    for (const bad of ["=HYPERLINK(1)", "+1", "-1", "@SUM(A1)", "\t=1", "\n=1"]) {
      assert.ok(payoutCsv([row({ campaignName: bad })]).includes(`"'${bad}"`), bad);
    }
  });

  it("escapes quotes and leaves a missing method blank", () => {
    const csv = payoutCsv([row({ campaignName: 'The "Big" one', method: null, address: null })]);
    assert.ok(csv.includes('"The ""Big"" one"'));
    assert.ok(csv.includes('"2","","","3.12"'));
  });
});
