"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Wallet, X } from "lucide-react";
import { Button, Dialog, Field } from "@/components/ui";
import { approveCampaign, rejectCampaign } from "@/lib/admin-actions";
import { call } from "@/lib/action-result";
import TopupDialog from "./TopupDialog";

/** Approve / reject controls on the admin campaign detail view.
 *  Only pending briefs need a decision; every other status renders nothing. */
export default function CampaignDetailActions({
  campaignId,
  campaignName,
  status,
  brandName,
  brandBalance,
  brandId,
  budgetCap,
}: {
  campaignId: string;
  campaignName: string;
  status: string;
  brandName?: string;
  /** null = unknown (balance lookup failed); approval re-checks server-side. */
  brandBalance?: number | null;
  brandId?: string | null;
  budgetCap?: number | null;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [toppingUp, setToppingUp] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const router = useRouter();

  if (status !== "pending") return null;
  const unfunded = brandBalance != null && brandBalance <= 0;

  async function handleApprove() {
    setBusy(true);
    setError(null);
    try {
      await call(approveCampaign(campaignId));
      router.refresh();
    } catch (e: any) {
      setError(e.message ?? "Approval failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleReject() {
    setBusy(true);
    setError(null);
    try {
      await call(rejectCampaign(campaignId, reason));
      router.refresh();
    } catch (e: any) {
      setError(e.message ?? "Rejection failed.");
    } finally {
      setBusy(false);
      setRejecting(false);
      setReason("");
    }
  }

  return (
    <div className="space-y-3">
      {error && (
        <p className="rounded-md bg-status-error/10 px-4 py-2.5 text-sm text-status-error">{error}</p>
      )}
      {notice && (
        <p className="rounded-md bg-status-success/10 px-4 py-2.5 text-sm text-status-success">{notice}</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-ink-soft">This brief is awaiting approval:</span>
        <Button onClick={() => setRejecting(true)} disabled={busy} variant="outline" className="!px-3 !py-1.5 text-xs !text-status-error !border-status-error/30 hover:!bg-status-error/10">
          <X size={14} /> Reject
        </Button>
        {brandId && (
          <Button onClick={() => { setError(null); setToppingUp(true); }} variant="outline" className="!px-3 !py-1.5 text-xs">
            <Wallet size={14} /> Top up
          </Button>
        )}
        <Button onClick={handleApprove} disabled={busy || unfunded} className="!px-3 !py-1.5 text-xs">
          <Check size={14} /> {busy ? "…" : "Approve"}
        </Button>
      </div>
      {brandBalance != null && (
        <p className={`text-sm ${unfunded ? "text-status-warning" : "text-ink-soft"}`}>
          {brandName ?? "Brand"} balance: <span className="font-semibold">${brandBalance.toFixed(2)}</span>
          {unfunded && (
            <>
              {" "}· A campaign can&apos;t go live until the brand has funds. Use{" "}
              <span className="font-medium">Top up</span> to record their payment and approve in one step.
            </>
          )}
        </p>
      )}
      {toppingUp && brandId && (
        <TopupDialog
          brandId={brandId}
          brandName={brandName ?? "this brand"}
          balance={brandBalance ?? null}
          suggestedAmount={budgetCap}
          campaign={{ id: campaignId, name: campaignName, status }}
          onClose={() => setToppingUp(false)}
          onDone={(msg) => {
            setToppingUp(false);
            setNotice(msg);
            router.refresh();
          }}
        />
      )}
      {rejecting && (
        <Dialog
          title={`Reject “${campaignName}”?`}
          subtitle="The brand will see your reason and can revise and resubmit."
          onClose={() => { setRejecting(false); setReason(""); }}
        >
          <Field label="Reason (shown to the brand)">
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              placeholder="Optional"
              className="w-full rounded-lg border border-line/20 bg-paper px-3 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:border-ink/40 focus:outline-none"
            />
          </Field>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setRejecting(false); setReason(""); }}>
              Cancel
            </Button>
            <Button onClick={handleReject} disabled={busy} className="!bg-status-error hover:!bg-status-error/90">
              {busy ? "Rejecting…" : "Reject brief"}
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
