"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, EmptyState, Field, inputCls } from "@/components/ui";
import { getAllBrands, getRecentTopups, recordTopup } from "@/lib/admin-actions";
import { formatMoney } from "@/lib/format";
import { call } from "@/lib/action-result";
import { SortTh, useSort, type SortColumns } from "@/components/admin/SortableTable";

type Brands = Awaited<ReturnType<typeof getAllBrands>>;
type Topups = Awaited<ReturnType<typeof getRecentTopups>>;

const COLUMNS = {
  date: (t) => t.createdAt,
  brand: (t) => t.brandName,
  amount: (t) => t.amount,
  method: (t) => t.method,
  reference: (t) => t.reference,
} satisfies SortColumns<Topups[number], string>;

const METHOD_LABELS: Record<string, string> = {
  paypal: "PayPal",
  crypto: "Crypto",
  wire: "Wire",
};

/** Short, stable tag for telling same-named brands apart. */
function shortId(id: string) {
  return id.slice(0, 8);
}

function brandLabel(b: Brands[number], duplicated: boolean) {
  const bits = [
    b.ownerEmail || b.contactEmail || "no email",
    `${b.campaignCount} campaign${b.campaignCount === 1 ? "" : "s"}${b.pendingCampaigns ? ` (${b.pendingCampaigns} pending)` : ""}`,
    `bal ${formatMoney(b.balance)}`,
  ];
  if (duplicated) bits.push(`#${shortId(b.id)}`);
  return `${b.name} — ${bits.join(" · ")}`;
}

export default function TopupRecorder({
  brands,
  initial,
  initialBrandId = "",
}: {
  brands: Brands;
  initial: Topups;
  initialBrandId?: string;
}) {
  const [brandId, setBrandId] = useState(brands.some((b) => b.id === initialBrandId) ? initialBrandId : "");
  const dupNames = useMemo(() => {
    const seen: Record<string, number> = {};
    for (const b of brands) {
      const k = b.name.trim().toLowerCase();
      seen[k] = (seen[k] ?? 0) + 1;
    }
    return new Set(Object.keys(seen).filter((k) => seen[k] > 1));
  }, [brands]);
  const selected = brands.find((b) => b.id === brandId) ?? null;
  const selectedIsDup = selected ? dupNames.has(selected.name.trim().toLowerCase()) : false;
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("");
  const [reference, setReference] = useState("");
  const [saving, setSaving] = useState(false);
  const { sorted, th } = useSort(initial, COLUMNS);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const router = useRouter();

  async function handleRecord() {
    const amt = Number(amount);
    if (!brandId) {
      setError("Pick a brand first.");
      return;
    }
    if (!(amt > 0)) {
      setError("Enter a positive amount.");
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await call(recordTopup({
        brandId,
        amount: amt,
        method: method || undefined,
        reference: reference || undefined,
      }));
      const b = brands.find((x) => x.id === brandId);
      const brandName = b ? `${b.name} (${b.ownerEmail || shortId(b.id)})` : "brand";
      setSuccess(`Recorded ${formatMoney(amt)} top-up for ${brandName}.`);
      setAmount("");
      setMethod("");
      setReference("");
      router.refresh();
    } catch (e: any) {
      setError(e.message ?? "Record top-up failed.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card className="space-y-4 p-6">
        <h2 className="text-base font-bold text-ink">Record a top-up</h2>
        {error && (
          <p className="rounded-md bg-status-error/10 px-4 py-2.5 text-sm text-status-error">{error}</p>
        )}
        {success && (
          <p className="rounded-md bg-status-success/10 px-4 py-2.5 text-sm text-status-success">
            {success}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Brand">
            <select
              className={inputCls}
              value={brandId}
              onChange={(e) => setBrandId(e.target.value)}
            >
              <option value="">Select a brand…</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {brandLabel(b, dupNames.has(b.name.trim().toLowerCase()))}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Amount (USD)">
            <input
              className={inputCls}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="500"
              inputMode="decimal"
              type="number"
              min="0"
              step="0.01"
            />
          </Field>
          <Field label="Method">
            <select
              className={inputCls}
              value={method}
              onChange={(e) => setMethod(e.target.value)}
            >
              <option value="">Not specified</option>
              <option value="paypal">PayPal</option>
              <option value="crypto">Crypto</option>
              <option value="wire">Wire</option>
            </select>
          </Field>
          <Field label="Reference (optional)">
            <input
              className={inputCls}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Invoice / receipt reference"
            />
          </Field>
        </div>
        {selected && (
          <div
            className={`rounded-md px-4 py-3 text-sm ${selectedIsDup ? "bg-status-warning/10 text-ink" : "bg-ink/[0.04] text-ink-soft"}`}
          >
            {selectedIsDup && (
              <p className="mb-1 font-semibold text-status-warning">
                More than one brand is called “{selected.name}”. Check the owner email below before recording.
              </p>
            )}
            <p>
              Owner <span className="font-medium text-ink">{selected.ownerEmail || "—"}</span>
              {selected.contactEmail && selected.contactEmail !== selected.ownerEmail && <> · contact {selected.contactEmail}</>}
              {" "}· {selected.campaignCount} campaign{selected.campaignCount === 1 ? "" : "s"}
              {selected.pendingCampaigns > 0 && <> ({selected.pendingCampaigns} pending)</>}
              {" "}· balance <span className="font-medium text-ink">{formatMoney(selected.balance)}</span>
              {" "}· created {selected.createdAt}
            </p>
            <p className="mt-1 font-mono text-[11px] text-ink-faint">ID {selected.id}</p>
            <p className="mt-1 text-xs text-ink-faint">
              Tip: the safest way to fund a specific campaign is the Top up button on its row in Campaigns.
            </p>
          </div>
        )}
        {dupNames.size > 0 && !selected && (
          <p className="text-xs text-status-warning">
            Some brands share a name. Each option shows the owner email and balance so you can tell them apart.
          </p>
        )}
        <Button onClick={handleRecord} disabled={saving}>
          {saving ? "Recording…" : "Record top-up"}
        </Button>
      </Card>

      <div>
        <h2 className="mb-3 text-base font-bold text-ink">Recent top-ups</h2>
        {initial.length === 0 ? (
          <EmptyState title="No top-ups yet" body="Recorded top-ups will appear here." />
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-line/10 bg-ink/[0.03] text-xs sm:text-[11px] uppercase tracking-wider text-ink-faint">
                  <SortTh {...th("date")}>Date</SortTh>
                  <SortTh {...th("brand")}>Brand</SortTh>
                  <SortTh {...th("amount")} align="right">Amount</SortTh>
                  <SortTh {...th("method")}>Method</SortTh>
                  <SortTh {...th("reference")}>Reference</SortTh>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/10">
                {sorted.map((t) => (
                  <tr key={t.id} className="transition hover:bg-ink/[0.03]">
                    <td className="px-4 py-3 text-ink-soft">{t.createdAt}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-ink">{t.brandName}</div>
                      {dupNames.has(t.brandName.trim().toLowerCase()) && (
                        <div className="text-xs text-ink-faint">
                          {brands.find((b) => b.id === t.brandId)?.ownerEmail || `#${shortId(t.brandId)}`}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-status-success">
                      {formatMoney(t.amount)}
                    </td>
                    <td className="px-4 py-3 text-ink">
                      {t.method ? (
                        METHOD_LABELS[t.method] ?? t.method
                      ) : (
                        <span className="text-xs text-ink-faint">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-ink-soft">
                      {t.reference ?? <span className="text-xs text-ink-faint">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
