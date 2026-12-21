import { ProgressBar } from "./ui";
import { formatMoney } from "@/lib/format";
import type { Campaign } from "@/lib/types";

/** Earned against the budget. Public pages get no dollar amounts (withoutMoney
 *  removes them on the server), so there it shows the percent alone. */
export default function BudgetProgress({ campaign, className = "" }: { campaign: Campaign; className?: string }) {
  const progress = campaign.budgetProgress;
  if (!progress) return null;
  const { earned, pct } = progress;
  const withMoney = earned != null && campaign.budgetCap != null;
  return (
    <div className={className}>
      <div className="tnum mb-1.5 flex items-baseline justify-between gap-3 text-xs">
        <span className="text-ink-soft">
          {withMoney ? (
            <>
              <span className="text-sm font-bold text-ink">{formatMoney(earned)}</span> paid to clippers of {formatMoney(campaign.budgetCap!)}
            </>
          ) : (
            "Budget used"
          )}
        </span>
        <span className="font-semibold text-ink">{pct}%</span>
      </div>
      <ProgressBar pct={pct} label="Campaign budget paid to clippers" />
      {campaign.ratioPreview && (
        <p className="mt-1 text-xs text-ink-faint">
          Admin preview 1:{campaign.ratioPreview.ratio}. Real budget {formatMoney(campaign.ratioPreview.realCap)}.
        </p>
      )}
    </div>
  );
}
