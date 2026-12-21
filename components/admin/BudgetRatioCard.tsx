"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Field, inputCls } from "@/components/ui";
import { setBudgetRatio } from "@/lib/admin-actions";
import { call } from "@/lib/action-result";
import { hasBudget } from "@/lib/budget-progress";
import { formatMoney } from "@/lib/format";

/** Admin-only preview of the budget bar scaled by 1:N. Only admin accounts
 *  ever see the scaled numbers (lib/budget-display.ts); this page stays real. */
export default function BudgetRatioCard({ campaignId, budgetCap, ratio }: {
  campaignId: string;
  budgetCap: number | null;
  ratio: number | null;
}) {
  const router = useRouter();
  const canUse = hasBudget(budgetCap);
  const [on, setOn] = useState(ratio !== null);
  const [value, setValue] = useState(ratio !== null ? String(ratio) : "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      await call(setBudgetRatio(campaignId, on ? Number(value) : null));
      setMessage({ tone: "ok", text: on ? "Saved. Admin accounts now see the scaled numbers." : "Preview turned off." });
      router.refresh();
    } catch (e) {
      setMessage({ tone: "err", text: e instanceof Error ? e.message : "Could not save." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-3 p-5">
      <div className="micro-label">Budget preview ratio (admin accounts only)</div>
      <label className={`flex items-start gap-3 text-sm font-semibold text-ink ${canUse ? "" : "opacity-60"}`}>
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-current" checked={on && canUse} disabled={!canUse} onChange={(e) => setOn(e.target.checked)} />
        <span>
          Show this campaign&apos;s budget and earned money scaled by 1:N
          <span className="mt-0.5 block text-xs font-normal text-ink-faint">
            {canUse
              ? `Real budget ${formatMoney(budgetCap as number)}. Only admin accounts see the scaled numbers, tagged as a preview. Clippers and brands always see the real ones, and nothing that pays or limits reads it.`
              : "Set a budget cap on this campaign first."}
          </span>
        </span>
      </label>
      <div className="max-w-[12rem]">
        <Field label="Ratio 1 : N (whole number, 2 to 1000)">
          <input className={inputCls} type="number" min="2" max="1000" step="1" value={value} onChange={(e) => setValue(e.target.value)} disabled={!on || !canUse} placeholder="e.g. 20" />
        </Field>
      </div>
      {message && <p role="status" className={`text-sm ${message.tone === "ok" ? "text-status-success" : "text-status-error"}`}>{message.text}</p>}
      <Button onClick={save} disabled={busy || !canUse}>{busy ? "Saving…" : "Save"}</Button>
    </Card>
  );
}
