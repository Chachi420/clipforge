"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui";
import { markPayoutPaid, rejectPayoutRequest, type PendingPayout } from "@/lib/admin-actions";
import { PAYOUT_METHOD_LABELS } from "@/lib/types";
import { formatCompact, formatMoney } from "@/lib/format";
import { call } from "@/lib/action-result";
import { SortTh, useSort, type SortColumns } from "@/components/admin/SortableTable";

const COLUMNS = {
  user: (p) => p.displayName || p.userEmail,
  campaign: (p) => p.campaignName,
  period: (p) => p.periodStart,
  stats: (p) => p.totalViews,
  method: (p) => p.method,
  amount: (p) => p.amount,
} satisfies SortColumns<PendingPayout, string>;

export default function PayoutsClient({ initial }: { initial: PendingPayout[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const { sorted, th } = useSort(initial, COLUMNS);

  async function handleMarkPaid(id: string, amount: number) {
    if (
      !confirm(
        `Mark this payout as PAID for ${formatMoney(amount)}? Only do this after the money has actually been sent.`
      )
    )
      return;
    setBusy(id);
    setError(null);
    try {
      await call(markPayoutPaid(id));
      router.refresh();
    } catch (e: any) {
      setError(e.message ?? "Mark paid failed.");
    } finally {
      setBusy(null);
    }
  }

  async function handleReject(id: string, who: string) {
    if (
      !confirm(
        `Reject ${who}'s whole payout request (all of their waiting rows)? Flag any suspicious clips FIRST: views on unflagged clips go back on their balance.`
      )
    )
      return;
    setBusy(id);
    setError(null);
    try {
      await call(rejectPayoutRequest(id));
      router.refresh();
    } catch (e: any) {
      setError(e.message ?? "Reject failed.");
    } finally {
      setBusy(null);
    }
  }

  if (initial.length === 0) {
    return <EmptyState title="Nothing to pay" body="No payouts are awaiting your review." />;
  }

  return (
    <div className="space-y-4">
      {error && (
        <p className="rounded-md bg-status-error/10 px-4 py-2.5 text-sm text-status-error">{error}</p>
      )}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-sm">
          <thead>
            <tr className="border-b border-line/10 bg-ink/[0.03] text-xs sm:text-[11px] uppercase tracking-wider text-ink-faint">
              <SortTh {...th("user")}>User</SortTh>
              <SortTh {...th("campaign")}>Campaign · Cycle</SortTh>
              <SortTh {...th("period")}>Period</SortTh>
              <SortTh {...th("stats")}>Stats</SortTh>
              <SortTh {...th("method")}>Method</SortTh>
              <SortTh {...th("amount")} align="right">Amount</SortTh>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/10">
            {sorted.map((p) => (
              <tr key={p.id} className="transition hover:bg-ink/[0.03]">
                <td className="px-4 py-3">
                  <div className="font-medium text-ink">{p.displayName}</div>
                  <div className="text-xs text-ink-faint">{p.userEmail}</div>
                </td>
                <td className="px-4 py-3 text-ink">
                  {p.campaignName} <span className="text-ink-faint">#{p.cycleNumber}</span>
                </td>
                <td className="px-4 py-3 text-ink-soft">{p.period}</td>
                <td className="px-4 py-3 text-ink-soft">
                  {formatCompact(p.totalViews)} views · {p.totalClips} clips
                </td>
                <td className="px-4 py-3">
                  {p.method ? (
                    <Badge tone="blue">
                      {PAYOUT_METHOD_LABELS[p.method as keyof typeof PAYOUT_METHOD_LABELS] ?? p.method}
                    </Badge>
                  ) : (
                    <span className="text-xs text-ink-faint">Not set</span>
                  )}
                  {p.address && (
                    <div className="mt-1 max-w-[220px] truncate font-mono text-xs text-ink-soft" title={p.address}>
                      {p.address}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3 text-right font-bold text-status-success">
                  {formatMoney(p.amount)}
                </td>
                <td className="px-4 py-3 text-right">
                  <Button
                    onClick={() => handleMarkPaid(p.id, p.amount)}
                    disabled={busy === p.id}
                    className="!px-3 !py-1.5 text-xs"
                  >
                    <Check size={14} /> {busy === p.id ? "…" : "Mark paid"}
                  </Button>
                  <button
                    type="button"
                    onClick={() => handleReject(p.id, p.displayName || p.userEmail)}
                    disabled={busy === p.id}
                    className="ml-3 text-xs text-status-error underline disabled:opacity-50"
                  >
                    Reject
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          </table>
        </div>
      </Card>
      <p className="text-xs text-ink-faint">
        Marking paid sets the payout&apos;s final amount to its estimate and flips its status
        to paid. Only mark paid after the money has actually left your account. One
        request can have a row per campaign; Reject cancels all of that clipper&apos;s
        waiting rows.
      </p>
    </div>
  );
}
