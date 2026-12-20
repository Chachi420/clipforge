"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { Badge, Button, Card, EmptyState, PlatformDot, inputCls } from "@/components/ui";
import { approveAccount, rejectAccount, type PendingVerification } from "@/lib/admin-actions";
import { PLATFORM_LABELS } from "@/lib/types";
import { call } from "@/lib/action-result";
import { SortTh, useSort, type SortColumns } from "@/components/admin/SortableTable";

const COLUMNS = {
  account: (v) => v.handle,
  user: (v) => v.displayName || v.userEmail,
  connected: (v) => v.connectedAt,
  followers: (v) => v.followerCount,
} satisfies SortColumns<PendingVerification, string>;

export default function VerificationsClient({ initial }: { initial: PendingVerification[] }) {
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const { sorted, th } = useSort(initial, COLUMNS);

  async function handleApprove(id: string) {
    const n = Number(counts[id] ?? "");
    if (!Number.isFinite(n) || n < 0) {
      setError("Enter the follower count before approving.");
      return;
    }
    setBusy(id);
    setError(null);
    try {
      await call(approveAccount(id, Math.floor(n)));
      router.refresh();
    } catch (e: any) {
      setError(e.message ?? "Approve failed.");
    } finally {
      setBusy(null);
    }
  }

  async function handleReject(id: string) {
    if (!confirm("Reject this account? It will be removed; the user can re-add it.")) return;
    setBusy(id);
    setError(null);
    try {
      await call(rejectAccount(id));
      router.refresh();
    } catch (e: any) {
      setError(e.message ?? "Reject failed.");
    } finally {
      setBusy(null);
    }
  }

  if (initial.length === 0) {
    return <EmptyState title="Queue clear" body="No accounts are waiting for verification." />;
  }

  return (
    <div className="space-y-4">
      {error && (
        <p className="rounded-md bg-status-error/10 px-4 py-2.5 text-sm text-status-error">{error}</p>
      )}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[800px] text-left text-sm">
          <thead>
            <tr className="border-b border-line/10 bg-ink/[0.03] text-xs sm:text-[11px] uppercase tracking-wider text-ink-faint">
              <SortTh {...th("account")}>Account</SortTh>
              <SortTh {...th("user")}>User</SortTh>
              <th className="px-4 py-3">Code</th>
              <SortTh {...th("connected")}>Connected</SortTh>
              <SortTh {...th("followers")}>Followers</SortTh>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/10">
            {sorted.map((v) => (
              <tr key={v.id} className="transition hover:bg-ink/[0.03]">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2 font-medium text-ink">
                    <PlatformDot platform={v.platform} />
                    {v.handle}
                  </div>
                  <div className="mt-0.5 text-xs capitalize text-ink-faint">
                    {PLATFORM_LABELS[v.platform as keyof typeof PLATFORM_LABELS] ?? v.platform}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="text-ink">{v.displayName}</div>
                  <div className="text-xs text-ink-faint">{v.userEmail}</div>
                </td>
                <td className="px-4 py-3">
                  <code className="rounded-lg bg-surface-deep px-2.5 py-1 font-mono text-sm font-bold tracking-widest text-ink">
                    {v.verificationCode}
                  </code>
                </td>
                <td className="px-4 py-3 text-ink-soft">{v.connectedAt}</td>
                <td className="px-4 py-3">
                  <input
                    type="number"
                    min={0}
                    value={counts[v.id] ?? ""}
                    onChange={(e) => setCounts((c) => ({ ...c, [v.id]: e.target.value }))}
                    placeholder="e.g. 2400"
                    className={`${inputCls} max-w-[130px]`}
                  />
                </td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-2">
                    <Button
                      onClick={() => handleApprove(v.id)}
                      disabled={busy === v.id}
                      className="!px-3 !py-1.5 text-xs"
                    >
                      <Check size={14} /> {busy === v.id ? "…" : "Approve"}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => handleReject(v.id)}
                      disabled={busy === v.id}
                      className="!px-3 !py-1.5 text-xs"
                    >
                      <X size={14} /> Reject
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          </table>
        </div>
      </Card>
      <p className="text-xs text-ink-faint">
        Approve only after confirming the code is in the account&apos;s bio.
        Rejecting removes the account; the user can re-add it.
      </p>
    </div>
  );
}
