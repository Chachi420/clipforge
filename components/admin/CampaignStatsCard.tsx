import { Badge, Card, Stat } from "@/components/ui";
import { formatCompact, formatMoney } from "@/lib/format";
import { budgetHealth, estimateFromViews, type CampaignAdminStats } from "@/lib/admin-campaign-stats";

const TIMESTAMP_CHARS = 16; // "2026-12-15T09:30"

/**
 * Views, active clippers, estimated payout and budget use for one campaign.
 * `stats` is null when the numbers could not be read (the migration is missing
 * or the database failed): say so, never show zeros.
 */
export default function CampaignStatsCard({
  stats,
  ratePer100k,
  takeRate,
  budgetCap,
  unpaidAsOf,
  paysPerView,
}: {
  stats: CampaignAdminStats | null;
  ratePer100k: number;
  takeRate: number | null;
  budgetCap: number | null;
  unpaidAsOf: string | null;
  /** False for bounty and prize-pot campaigns, which pay by other rates. */
  paysPerView: boolean;
}) {
  if (!stats) {
    return (
      <Card className="p-5">
        <p className="text-sm text-status-error">
          Views, clippers and payout could not be loaded. Check that migration 038_admin_stats.sql has been run.
        </p>
      </Card>
    );
  }
  const estimate = estimateFromViews(stats.trackedViews, ratePer100k, takeRate);
  const hasCap = budgetCap != null && budgetCap > 0;
  const health = budgetHealth(stats.brandCost, budgetCap);
  const views = stats.trackedViews.toLocaleString("en-US");

  return (
    <Card className="p-5">
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Views on approved clips" value={formatCompact(stats.trackedViews)} sub={`${views} latest readings added up`} />
        <Stat
          label="Active clippers"
          value={String(stats.clippers)}
          sub={`submitted at least 1 clip · ${stats.trackedClippers} with an approved clip`}
        />
        <Stat
          label="Estimated payout"
          value={formatMoney(estimate.clippers)}
          sub={`to clippers · brand pays ${formatMoney(estimate.brand)} with the fee (${views} views ÷ 100k × ${formatMoney(ratePer100k)})`}
        />
        <Stat
          label="Budget used"
          value={hasCap ? `${Math.round((stats.brandCost / budgetCap) * 100)}%` : "No cap"}
          sub={hasCap ? `${formatMoney(stats.brandCost)} of ${formatMoney(budgetCap)}` : "Brand set no budget cap"}
        />
      </div>
      <p className="mt-4 flex flex-wrap items-center gap-2 text-xs text-ink-faint">
        {health !== "ok" && (
          <Badge tone={health === "over" ? "red" : "amber"}>{health === "over" ? "Over budget" : "Near budget cap"}</Badge>
        )}
        The estimate is views × rate. Real pay also depends on minimum views, follower tiers, bounty rates and views a
        clip had before it was submitted, which are not paid.
        {!paysPerView && " This campaign is not plain pay-per-view, so treat the estimate as rough."} Counted so far:{" "}
        {formatMoney(stats.clipperPayout)} to clippers (requested payouts plus earnings the daily scan has counted), as
        of the daily scan
        {unpaidAsOf ? ` (last ${unpaidAsOf.slice(0, TIMESTAMP_CHARS).replace("T", " ")} UTC)` : ", which has not run for this campaign yet"}.
      </p>
    </Card>
  );
}
