"use client";
import Link from "next/link";
import { ArrowUpRight, BadgeCheck, Lock } from "lucide-react";
import { ProgressBar } from "./ui";
import type { Campaign } from "@/lib/types";
import CampaignCover from "./CampaignCover";
import { PlatformChips, budgetText, coverChipCls, isEnded, rewardText, statusLabel } from "./campaign-meta";

/**
 * Poster-style campaign card. The whole card is one control: a button that
 * opens the campaign overlay (CampaignGrid owns the open state and the URL),
 * or, once joined, a link straight to the campaign page.
 */
export default function CampaignCard({
  campaign,
  funded = false,
  hideMoney = false,
  onOpen,
}: {
  campaign: Campaign;
  funded?: boolean;
  /** Public pages: no reward rate or budget; signed-in clippers see them in the dashboard. */
  hideMoney?: boolean;
  onOpen: (c: Campaign) => void;
}) {
  const ended = isEnded(campaign);
  const joined = Boolean(campaign.isJoined) && !ended;
  const cls = `group flex w-full flex-col overflow-hidden rounded-card border border-line/10 bg-surface text-left transition-[border-color,transform,box-shadow] duration-200 ease-out hover:border-ink/25 [@media(hover:hover)_and_(prefers-reduced-motion:no-preference)]:hover:-translate-y-1 [@media(hover:hover)]:hover:shadow-xl motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink active:scale-[0.99] ${ended ? "opacity-75" : ""}`;

  const content = (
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
          {campaign.status === "private" && ended && <span className={coverChipCls}>Closed</span>}
          {funded && !ended && (
            <span className={coverChipCls} title="This brand has deposited funds — payouts are backed by real money">
              <BadgeCheck size={11} aria-hidden /> Verified funds
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4 pt-2">
        <h3 className="line-clamp-2 text-base font-bold text-ink">{campaign.name}</h3>
        <PlatformChips platforms={campaign.platforms} />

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

        {/* Spend isn't loaded per card (keeps the list fast), so the bar only shows once a campaign is done. */}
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
    // No prefetch: each one runs a server function per visible card (see Sidebar).
    return (
      <Link href={`/dashboard/campaigns/${campaign.slug}`} prefetch={false} data-campaign-card={campaign.slug} className={cls}>
        {content}
      </Link>
    );
  }
  return (
    <button type="button" onClick={() => onOpen(campaign)} aria-haspopup="dialog" data-campaign-card={campaign.slug} className={cls}>
      {content}
    </button>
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
