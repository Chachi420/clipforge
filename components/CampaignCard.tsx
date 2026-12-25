"use client";
import WarmLink from "@/components/WarmLink";
import { ArrowUpRight, BadgeCheck, Lock } from "lucide-react";
import { ProgressBar } from "./ui";
import { PLATFORM_LABELS, type Campaign } from "@/lib/types";
import BudgetProgress from "./BudgetProgress";
import CampaignCover from "./CampaignCover";
import { PlatformChips, budgetText, coverChipCls, isEnded, rewardText, statusLabel } from "./campaign-meta";
import { postPlatforms } from "@/lib/reel-types";

/**
 * Poster-style campaign card. The whole card is one control: a button that
 * opens the campaign overlay (CampaignGrid owns the open state and the URL),
 * or, once joined, a link straight to the campaign page.
 */
export default function CampaignCard({
  campaign,
  funded = false,
  hideMoney = false,
  compact = false,
  onOpen,
}: {
  campaign: Campaign;
  funded?: boolean;
  /** Public pages: no reward rate or budget; signed-in clippers see them in the dashboard. */
  hideMoney?: boolean;
  /** Fixed-width card for the dashboard home's scrolling row. */
  compact?: boolean;
  onOpen: (c: Campaign) => void;
}) {
  const ended = isEnded(campaign);
  const joined = Boolean(campaign.isJoined) && !ended;
  const cls = `group flex ${compact ? "w-[min(19.5rem,82vw)] shrink-0 snap-start" : "w-full"} flex-col overflow-hidden rounded-card border border-line/10 bg-surface text-left transition-[border-color,transform,box-shadow] duration-200 ease-out hover:border-ink/25 [@media(hover:hover)_and_(prefers-reduced-motion:no-preference)]:hover:-translate-y-1 [@media(hover:hover)]:hover:shadow-xl motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink active:scale-[0.99] ${ended ? "opacity-75" : ""}`;

  const content = compact ? (
    <CompactBody campaign={campaign} funded={funded} hideMoney={hideMoney} joined={joined} ended={ended} />
  ) : (
    <>
      <div className="relative aspect-[16/10] w-full overflow-hidden">
        <CampaignCover campaign={campaign} className="transition-transform duration-500 group-hover:scale-[1.03]" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-surface to-transparent" />
        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          {campaign.status === "private" && (
            <span className={coverChipCls}><Lock size={11} aria-hidden /> Private</span>
          )}
          {campaign.status !== "private" && (
            <span className={coverChipCls}>
              {campaign.status === "active" && !ended && <LiveDot />}
              {statusLabel(campaign)}
            </span>
          )}
          {campaign.status === "private" && ended && <span className={coverChipCls}>Ended</span>}
          {funded && !ended && (
            <span className={coverChipCls} title="This brand has deposited funds — payouts are backed by real money">
              <BadgeCheck size={11} aria-hidden /> Verified funds
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4 pt-2">
        <h3 className="line-clamp-2 text-base font-bold text-ink">{campaign.name}</h3>
        <PlatformChips platforms={postPlatforms(campaign)} />

        {!hideMoney && (
        <dl className="grid grid-cols-2 divide-x divide-line/10 rounded-card bg-ink/[0.04]">
          <div className="px-3 py-2.5">
            <dt className="micro-label truncate">Reward rate</dt>
            <dd className="tnum mt-0.5 text-lg font-extrabold leading-tight text-ink">{rewardText(campaign)}</dd>
          </div>
          <div className="px-3 py-2.5">
            <dt className="micro-label truncate">Budget</dt>
            <dd className="tnum mt-0.5 text-lg font-extrabold leading-tight text-ink">{budgetText(campaign)}</dd>
          </div>
        </dl>
        )}

        {/* Only when the brand turned it on; ended campaigns get the bar below instead. */}
        <BudgetProgress campaign={campaign} />

        {ended && (
          <div>
            <div className="mb-1.5 flex justify-between text-xs text-ink-soft">
              <span>Campaign progress</span>
              <span className="font-semibold text-ink">Completed</span>
            </div>
            <ProgressBar pct={100} />
          </div>
        )}

        <div className="flex-1" />
        <span className="glass-btn-primary flex min-h-[48px] w-full items-center justify-center gap-2 text-sm">
          {joined ? "Open campaign" : "View campaign"} <ArrowUpRight size={15} aria-hidden />
        </span>
      </div>
    </>
  );

  if (joined) {
    return (
      <WarmLink href={`/dashboard/campaigns/${campaign.slug}`} data-campaign-card={campaign.slug} className={cls}>
        {content}
      </WarmLink>
    );
  }
  return (
    <button type="button" onClick={() => onOpen(campaign)} aria-haspopup="dialog" data-campaign-card={campaign.slug} className={cls}>
      {content}
    </button>
  );
}

type BodyProps = { campaign: Campaign; funded: boolean; hideMoney: boolean; joined: boolean; ended: boolean };

function CompactBody({ campaign, funded, hideMoney, joined, ended }: BodyProps) {
  const live = campaign.status === "active" && !ended;
  return (
    <>
      <div className="aspect-video w-full overflow-hidden">
        <CampaignCover campaign={campaign} className="transition-transform duration-500 group-hover:scale-[1.03]" />
      </div>
      <div className="flex flex-1 flex-col gap-1.5 px-4 pb-3.5 pt-3">
        <p className="flex flex-wrap items-center justify-between gap-x-3 text-xs">
          <span className={`inline-flex items-center gap-1.5 font-medium ${live ? "text-status-success" : "text-ink-soft"}`}>
            {live && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />}
            {statusLabel(campaign)}
            {funded && !ended && ", verified funds"}
          </span>
          <span className="text-ink-faint">{campaign.platforms.map((p) => PLATFORM_LABELS[p] ?? p).join(", ")}</span>
        </p>
        <h3 className="line-clamp-1 text-base font-bold text-ink">{campaign.name}</h3>
        <BudgetProgress campaign={campaign} className="mt-1" />
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line/10 px-4 py-3">
        {!hideMoney && (
          <dl className="flex gap-5 whitespace-nowrap">
            <div>
              <dt className="text-xs text-ink-faint">Reward rate</dt>
              <dd className="tnum text-sm font-bold text-ink">{rewardText(campaign, " / 100K views")}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-faint">Budget</dt>
              <dd className="tnum text-sm font-bold text-ink">{budgetText(campaign)}</dd>
            </div>
          </dl>
        )}
        <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-ink">
          {joined ? "Open" : "View"} <ArrowUpRight size={15} aria-hidden />
        </span>
      </div>
    </>
  );
}

/** Green "live" dot for active campaigns. The ping is a transform/opacity
 *  animation (compositor-only) and is dropped for reduced-motion users. */
function LiveDot() {
  return (
    <span className="relative flex h-2 w-2" aria-hidden>
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:hidden" />
      <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
    </span>
  );
}
