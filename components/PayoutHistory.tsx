"use client";

import type { ReactNode } from "react";
import LocalTime from "@/components/LocalTime";
import { Badge, Card, SectionHead } from "@/components/ui";
import WarmLink from "@/components/WarmLink";
import { formatCompact, formatMoneyExact } from "@/lib/format";
import { PAYOUT_STATUS_LABEL, payoutCsv, type PayoutRequest, type PayoutSummary } from "@/lib/payout-history";
import { PAYOUT_METHOD_LABELS } from "@/lib/types";

function StatusBadge({ status }: { status: PayoutRequest["status"] }) {
  return <Badge tone={status === "paid" ? "success" : "default"}>{PAYOUT_STATUS_LABEL[status]}</Badge>;
}

/** Makes Excel read campaign names as UTF-8. */
const BYTE_ORDER_MARK = "\ufeff";

function download(requests: readonly PayoutRequest[]) {
  const csv = payoutCsv(requests.flatMap((r) => r.payouts));
  const url = URL.createObjectURL(new Blob([BYTE_ORDER_MARK, csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "wondeed-payout-history.csv";
  a.click();
  URL.revokeObjectURL(url);
}

/** Every request, with the campaigns it paid for and where it was sent. */
export default function PayoutHistory({ summary }: { summary: PayoutSummary | null }) {
  const requests = summary?.requests ?? [];
  let body: ReactNode;
  if (!summary) {
    body = <p className="text-sm text-ink-soft">We couldn&apos;t load your payouts. Refresh the page to try again.</p>;
  } else if (requests.length === 0) {
    body = (
      <div className="rounded-card border border-dashed border-line/25 p-6">
        <p className="font-semibold text-ink">No payouts yet</p>
        <p className="mt-1 text-sm text-ink-soft">
          Each payout you request shows here, with the campaigns and views it paid for.
        </p>
      </div>
    );
  } else {
    body = (
      <>
        <Card className="xl:hidden">
          <ul className="divide-y divide-line/10">
            {requests.map((r) => (
              <ListRow key={r.requestedAt} request={r} />
            ))}
          </ul>
        </Card>
        <Card className="hidden xl:block">
          <Table requests={requests} />
        </Card>
        <p className="mt-3 text-sm text-ink-soft">
          Paid means we have sent the money. Not received it? Check the account shown, then{" "}
          <WarmLink href="/dashboard/support" className="font-semibold text-ink underline underline-offset-2">
            contact support
          </WarmLink>{" "}
          with the request date and amount.
        </p>
      </>
    );
  }
  return (
    <section aria-labelledby="history-heading">
      <SectionHead id="history-heading" title="Payout history">
        {requests.length > 0 && (
          <button
            type="button"
            onClick={() => download(requests)}
            className="-my-3 -mr-3 min-h-[44px] shrink-0 rounded-full px-3 text-sm font-medium text-ink transition-colors hover:bg-ink/5"
          >
            Download CSV
          </button>
        )}
      </SectionHead>
      {summary && summary.paid > 0 && (
        <p className="-mt-2 mb-3 text-sm text-ink-soft">
          <span className="tnum">{formatMoneyExact(summary.paid)}</span> paid so far
        </p>
      )}
      {body}
    </section>
  );
}

const plural = (n: number, one: string) => `${formatCompact(n)} ${one}${n === 1 ? "" : "s"}`;

/** The campaigns in a request. Amounts and statuses only where they differ from the total. */
function Campaigns({ request }: { request: PayoutRequest }) {
  return (
    <ul className="space-y-2.5">
      {request.payouts.map((p) => (
        <li key={p.id} className="flex justify-between gap-4 text-sm">
          <div className="min-w-0">
            <p className="break-words font-medium text-ink">{p.campaignName}</p>
            <p className="text-ink-faint">
              {plural(p.clips, "clip")}, {plural(p.views, "view")}
              {request.status === "partly_paid" && (
                <span className="font-semibold text-ink">, {PAYOUT_STATUS_LABEL[p.status].toLowerCase()}</span>
              )}
            </p>
          </div>
          {request.payouts.length > 1 && <span className="tnum shrink-0 text-ink-soft">{formatMoneyExact(p.amount)}</span>}
        </li>
      ))}
    </ul>
  );
}

const goesTo = (r: PayoutRequest) =>
  [r.method && PAYOUT_METHOD_LABELS[r.method], r.address].filter(Boolean).join(", ") || "—";

/** Below xl: the table's five columns don't fit beside the menu. */
function ListRow({ request: r }: { request: PayoutRequest }) {
  return (
    <li className="space-y-2.5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="font-semibold text-ink">
          <LocalTime iso={r.requestedAt} to="day" />
        </span>
        <span className="flex items-center gap-2.5">
          <StatusBadge status={r.status} />
          <span className="tnum font-bold text-ink">{formatMoneyExact(r.amount)}</span>
        </span>
      </div>
      <Campaigns request={r} />
      <p className="break-all text-sm text-ink-faint">To {goesTo(r)}</p>
    </li>
  );
}

function Table({ requests }: { requests: PayoutRequest[] }) {
  const head = "px-5 py-3 font-medium";
  const cell = "px-5 py-4 align-top";
  return (
    <table className="w-full table-fixed text-left text-sm">
      <thead>
        <tr className="border-b border-line/10 text-ink-faint">
          <th scope="col" className={`${head} w-[17%]`}>Date</th>
          <th scope="col" className={head}>Campaigns</th>
          <th scope="col" className={`${head} w-[22%]`}>To</th>
          <th scope="col" className={`${head} w-[18%]`}>Status</th>
          <th scope="col" className={`${head} w-[14%] text-right`}>Amount</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line/10">
        {requests.map((r) => (
          <tr key={r.requestedAt}>
            <th scope="row" className={`${cell} font-semibold text-ink`}>
              <LocalTime iso={r.requestedAt} to="day" />
            </th>
            <td className={cell}>
              <Campaigns request={r} />
            </td>
            <td className={`${cell} break-words text-ink-soft`}>{goesTo(r)}</td>
            <td className={cell}>
              <StatusBadge status={r.status} />
            </td>
            <td className={`${cell} tnum text-right text-base font-bold text-ink`}>{formatMoneyExact(r.amount)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
