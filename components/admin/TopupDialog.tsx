"use client";
import { useState } from "react";
import { Button, Dialog, Field, inputCls } from "@/components/ui";
import { approveCampaign, recordTopup } from "@/lib/admin-actions";
import { call } from "@/lib/action-result";
import { formatMoney } from "@/lib/format";

/**
 * Record a top-up for one specific brand, keyed by its id — opened from a
 * campaign, so there is no brand name to pick (and no way to fund the wrong
 * one of two same-named brands). For a pending brief it can approve the
 * campaign in the same step once the funds are recorded.
 */
export default function TopupDialog({
  brandId,
  brandName,
  balance,
  suggestedAmount,
  campaign,
  onClose,
  onDone,
}: {
  brandId: string;
  brandName: string;
  balance: number | null;
  /** Prefill, e.g. the campaign's budget cap. */
  suggestedAmount?: number | null;
  /** When set and pending, offers "approve after recording". */
  campaign?: { id: string; name: string; status: string };
  onClose: () => void;
  /** Called with a success message after everything finished. */
  onDone: (message: string) => void;
}) {
  const [amount, setAmount] = useState(suggestedAmount && suggestedAmount > 0 ? String(suggestedAmount) : "");
  const [method, setMethod] = useState("");
  const [reference, setReference] = useState("");
  const canApprove = campaign?.status === "pending";
  const [approveAfter, setApproveAfter] = useState(canApprove);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recorded, setRecorded] = useState(false);

  async function handleSave() {
    const amt = Number(amount);
    if (!(amt > 0)) {
      setError("Enter an amount greater than $0.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      // Never record the same payment twice if only the approval step failed.
      if (!recorded) {
        await call(recordTopup({ brandId, amount: amt, method: method || undefined, reference: reference || undefined }));
        setRecorded(true);
      }
      if (canApprove && approveAfter && campaign) {
        try {
          await call(approveCampaign(campaign.id));
        } catch (e: any) {
          setError(`Top-up of ${formatMoney(amt)} was recorded, but approval failed: ${e.message ?? "unknown error"}`);
          return;
        }
        onDone(`Recorded ${formatMoney(amt)} for ${brandName} and approved “${campaign.name}”. It is now live.`);
      } else {
        onDone(`Recorded ${formatMoney(amt)} top-up for ${brandName}.`);
      }
    } catch (e: any) {
      setError(e.message ?? "Could not record the top-up.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      title={`Top up ${brandName}`}
      subtitle={`Current balance: ${balance != null ? formatMoney(balance) : "unknown"}. Record funds you've received from this brand.`}
      onClose={onClose}
    >
      <div className="space-y-4">
        {error && <p className="rounded-md bg-status-error/10 px-4 py-2.5 text-sm text-status-error">{error}</p>}
        <p className="rounded-md bg-ink/[0.04] px-3 py-2 font-mono text-[11px] text-ink-faint">Brand ID: {brandId}</p>
        <Field label="Amount (USD)">
          <input
            className={inputCls}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="200"
            inputMode="decimal"
            type="number"
            min="0"
            step="0.01"
            disabled={recorded}
            autoFocus
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Method">
            <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value)} disabled={recorded}>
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
              placeholder="Invoice / receipt ref"
              disabled={recorded}
            />
          </Field>
        </div>
        {canApprove && (
          <label className="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={approveAfter} onChange={(e) => setApproveAfter(e.target.checked)} />
            Approve “{campaign!.name}” right after recording
          </label>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving
              ? "Saving…"
              : recorded
                ? "Retry approval"
                : canApprove && approveAfter
                  ? "Record & approve"
                  : "Record top-up"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
