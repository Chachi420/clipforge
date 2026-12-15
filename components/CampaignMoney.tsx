import { Suspense } from "react";
import LocalTime from "@/components/LocalTime";
import { Badge, Card, ProgressBar, Skeleton } from "@/components/ui";
import WarmLink from "@/components/WarmLink";
import { phaseOf, type CampaignPhase } from "@/lib/campaign-brief";
import { getOwed, getPayoutDestination } from "@/lib/clipper-money";
import { formatMoneyExact, formatShort, formatTight } from "@/lib/format";
import { PAYOUT_STATUS_LABEL } from "@/lib/payout-history";
import { MIN_PAYOUT_USD, roundCents } from "@/lib/payout-math";
import { withEarned, type Owed } from "@/lib/payout-request";
import type { Campaign, Clip, Payout } from "@/lib/types";

type Props = { campaign: Campaign; clips: Clip[] | null; payouts: Payout[] | null };

const PAYOUTS_SHOWN = 5;
const linkCls = "inline-flex min-h-[44px] items-center text-sm font-semibold text-ink underline underline-offset-4";
const big = "tnum text-2xl font-bold text-ink";

/** How far they are from the total views this campaign pays from. */
function Progress({ held, phase, earned }: { held: Owed["held"][number]; phase: CampaignPhase; earned: number }) {
  const need = formatTight(held.need);
  return (
    <>
      <p className={earned > 0 ? "tnum text-base font-semibold text-ink" : big}>
        {formatShort(held.views)} <span className="text-sm font-medium text-ink-soft">of {need} views</span>
      </p>
      <ProgressBar pct={(held.views / held.need) * 100} label={`Views towards the ${need} this campaign pays from`} />
      <p className="text-sm text-ink-soft">
        {phase === "active" &&
          `${earned > 0 ? "New views are paid" : "You get paid"} once your clips reach ${need} views in total. About ${formatMoneyExact(held.amount)} so far, added to your balance then.`}
        {phase === "ended" && `This campaign pays from ${need} views in total, and it ended before you reached that.`}
        {phase !== "active" && phase !== "ended" && `The campaign stopped before you reached ${need} views in total. This can only pay if the brand restarts it.`}
      </p>
    </>
  );
}

/** What this campaign has earned the clipper. Every figure comes from the
 *  same sums as the clip table and the Payments page. */
async function Earned({ campaign, clips, payouts }: Props) {
  const [owed, destination] = await Promise.all([getOwed(), getPayoutDestination()]);
  if (!owed || !clips) {
    return <p className="text-sm text-ink-soft">We couldn&apos;t work out what you earned here. Refresh the page to try again.</p>;
  }
  const setUp = destination === "none" && (
    <WarmLink href="/dashboard/payments" className={linkCls}>Set up payments</WarmLink>
  );
  const held = owed.held.find((h) => h.campaignId === campaign.id && h.views > 0);
  const earned = roundCents(withEarned(clips, owed).reduce((sum, c) => sum + (c.earned ?? 0), 0));
  const ready = owed.lines.find((l) => l.campaignId === campaign.id)?.amount ?? 0;

  if (earned === 0 && !held && payouts?.length === 0) {
    return (
      <>
        <p className="text-sm text-ink-soft">
          No payouts yet.{setUp && " Choose how you want to be paid, so your first payout isn’t held up."}
        </p>
        {setUp}
      </>
    );
  }
  return (
    <>
      {(earned > 0 || !held) && (
        <p className={big}>
          {formatMoneyExact(earned)} <span className="text-sm font-medium text-ink-soft">earned here</span>
        </p>
      )}
      {held && <Progress held={held} phase={phaseOf(campaign)} earned={earned} />}
      {ready > 0 && (
        <p className="text-sm text-ink-soft">
          <strong className="font-semibold text-ink">{formatMoneyExact(ready)} not requested yet.</strong>{" "}
          {owed.total < MIN_PAYOUT_USD && `You can ask for a payout once your whole balance reaches $${MIN_PAYOUT_USD}.`}
        </p>
      )}
      {earned > 0 && ready === 0 && !held && <p className="text-sm text-ink-soft">Nothing left to request.</p>}
      {setUp || (ready > 0 && <WarmLink href="/dashboard/payments" className={linkCls}>Open Payments</WarmLink>)}
    </>
  );
}

export default function CampaignMoney(props: Props) {
  const { payouts } = props;
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="display text-xl">Your payouts</h2>
      <div className="mt-2 space-y-2">
        <Suspense fallback={<Skeleton lines={2} />}>
          <Earned {...props} />
        </Suspense>
        {!payouts && <p className="text-sm text-ink-soft">We couldn&apos;t load your payouts. Refresh the page to try again.</p>}
        {payouts && payouts.length > 0 && (
          <ul className="divide-y divide-line/10 border-t border-line/10">
            {payouts.slice(0, PAYOUTS_SHOWN).map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3 text-sm text-ink-soft">
                <span>Requested <LocalTime iso={p.requestedAt} to="day" /></span>
                <span className="flex items-center gap-3">
                  <Badge tone={p.status === "paid" ? "success" : "default"}>{PAYOUT_STATUS_LABEL[p.status]}</Badge>
                  <span className="tnum text-base font-semibold text-ink">{formatMoneyExact(p.amount)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {payouts && payouts.length > PAYOUTS_SHOWN && (
          <WarmLink href="/dashboard/payments" className={linkCls}>See all {payouts.length} on Payments</WarmLink>
        )}
      </div>
    </Card>
  );
}
