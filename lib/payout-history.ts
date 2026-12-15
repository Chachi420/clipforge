/**
 * A clipper's payouts as requests: what was asked for together, what is still
 * open, and the CSV. Pure; lib/db.ts reads the rows.
 */
import { PAYOUT_WITHIN_HOURS, roundCents } from "./payout-math.ts";
import { PAYOUT_METHOD_LABELS, type Payout } from "./types.ts";

const HOUR_MS = 3_600_000;

export const PAYOUT_STATUS_LABEL = { pending: "Being checked", partly_paid: "Partly paid", paid: "Paid" } as const;

export interface PayoutRequest {
  requestedAt: string;
  status: keyof typeof PAYOUT_STATUS_LABEL;
  amount: number;
  method: Payout["method"];
  address: string | null;
  /** One per campaign. */
  payouts: Payout[];
}

/** The oldest request still waiting for money. */
export interface OpenPayout {
  count: number;
  sentAt: string;
  dueAt: string;
  late: boolean;
}

export interface PayoutSummary {
  /** Newest first, like the rows. */
  requests: PayoutRequest[];
  /** Requested and not yet paid. */
  requested: number;
  paid: number;
  open: OpenPayout | null;
}

const total = (payouts: readonly Payout[]) => roundCents(payouts.reduce((sum, p) => sum + p.amount, 0));

/**
 * request_payout (migration 033) writes a request's rows in one transaction, so
 * they share created_at exactly. It is compared as text: a Date would drop the
 * microseconds.
 */
export function summarizePayouts(payouts: readonly Payout[], now: number): PayoutSummary {
  const groups = new Map<string, Payout[]>();
  for (const p of payouts) groups.set(p.requestedAt, [...(groups.get(p.requestedAt) ?? []), p]);

  const requests = [...groups].map(([requestedAt, rows]): PayoutRequest => {
    const unpaid = rows.filter((p) => p.status !== "paid").length;
    return {
      requestedAt,
      status: unpaid === 0 ? "paid" : unpaid === rows.length ? "pending" : "partly_paid",
      amount: total(rows),
      method: rows[0].method,
      address: rows[0].address,
      payouts: rows,
    };
  });

  const waiting = requests.filter((r) => r.status !== "paid");
  return {
    requests,
    requested: total(payouts.filter((p) => p.status !== "paid")),
    paid: total(payouts.filter((p) => p.status === "paid")),
    open: waiting.length > 0 ? openPayout(waiting, now) : null,
  };
}

function openPayout(waiting: readonly PayoutRequest[], now: number): OpenPayout {
  const oldest = waiting.reduce((a, b) => (Date.parse(b.requestedAt) < Date.parse(a.requestedAt) ? b : a));
  const due = Date.parse(oldest.requestedAt) + PAYOUT_WITHIN_HOURS * HOUR_MS;
  return {
    count: waiting.length,
    sentAt: oldest.requestedAt,
    dueAt: new Date(due).toISOString(),
    late: now > due,
  };
}

/** A quoted cell. A leading = + - @ would run as a formula in a spreadsheet. */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** One line per campaign in each request. */
export function payoutCsv(payouts: readonly Payout[]): string {
  const header = ["Requested (UTC)", "Campaign", "Status", "Views", "Clips", "Method", "To", "Amount (USD)"];
  const lines = payouts.map((p) => [
    p.requestedAt.slice(0, 10),
    p.campaignName,
    PAYOUT_STATUS_LABEL[p.status],
    String(p.views),
    String(p.clips),
    p.method ? PAYOUT_METHOD_LABELS[p.method] : "",
    p.address ?? "",
    p.amount.toFixed(2),
  ]);
  return [header, ...lines].map((line) => line.map(cell).join(",")).join("\r\n");
}
