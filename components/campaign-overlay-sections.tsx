"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, Eye, Users, X } from "lucide-react";
import { ProgressBar } from "./ui";
import { PlatformChips, chipCls } from "./campaign-meta";
import { postPlatforms } from "@/lib/reel-types";
import { paidProgress, type CampaignOverview } from "@/lib/campaign-overview-math";
import { joinCampaignInPlace } from "@/lib/eligibility";
import { discordGo } from "@/lib/discord-invite";
import { call } from "@/lib/action-result";
import { formatCompact, formatMoney } from "@/lib/format";
import type { Campaign } from "@/lib/types";

export type OverviewState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; data: CampaignOverview };

const quietCls = "py-3 text-center text-sm font-semibold text-ink-faint";
const primaryCls = "glass-btn-primary flex min-h-[48px] w-full items-center justify-center gap-2 text-sm";

function paidDetail(paidCap: number | null, target: number, ended: boolean): string {
  const soFar = ended ? "" : " so far";
  if (paidCap) return `of ${formatMoney(paidCap)} budget paid to clippers${soFar}`;
  if (target > 0) return `paid of ${formatMoney(target)} earned by clippers${soFar}`;
  return `paid to clippers${soFar}`;
}

export function PaidOut({ campaign, overview, ended }: { campaign: Campaign; overview: OverviewState; ended: boolean }) {
  if (overview.status === "loading") {
    return <div className="h-20 animate-pulse rounded-card bg-ink/[0.06]" aria-busy="true" aria-label="Loading stats" />;
  }
  if (overview.status === "error") return <p className="text-sm text-ink-faint">Stats unavailable right now.</p>;
  const stats = overview.data;
  const cap = campaign.budgetCap && campaign.budgetCap > 0 ? campaign.budgetCap : null;
  const { target, pct, fullyPaid } = paidProgress(stats, cap);
  return (
    <section className="space-y-3" aria-label="Campaign stats">
      {/* The budget bar above says the same thing, so it replaces this block when it's on (and a preview ratio would make it disagree with the card). */}
      {!campaign.budgetProgress && !campaign.ratioPreview && (
      <div>
        <ProgressBar pct={pct} />
        <div className="tnum mt-1.5 flex flex-wrap justify-between gap-x-3 text-sm">
          <span className="text-ink">
            <span className="font-bold">{formatMoney(stats.paidOut)}</span>{" "}
            <span className="text-ink-faint">{paidDetail(cap, target, ended)}</span>
          </span>
          {fullyPaid && <span className="font-semibold text-ink">Fully paid out</span>}
        </div>
      </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        <span className={chipCls}><Users size={12} aria-hidden /> {formatCompact(stats.clipCount)} clips</span>
        <span className={chipCls}><Eye size={12} aria-hidden /> {formatCompact(stats.totalViews)} views</span>
      </div>
      <PlatformChips platforms={postPlatforms(campaign)} />
    </section>
  );
}

export function TopEarners({ overview, ended }: { overview: OverviewState; ended: boolean }) {
  // Final results only: the server sends none for a live campaign either.
  if (!ended || overview.status !== "ready" || overview.data.topEarners.length === 0) return null;
  return (
    <section aria-label="Top earner">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="micro-label">Top earner</h3>
        <span className="micro-label">Final results</span>
      </div>
      <ol className="divide-y divide-line/10 rounded-card border border-line/10">
        {overview.data.topEarners.map((t) => (
          <li key={t.rank} className="tnum flex items-center gap-3 px-4 py-3 text-sm">
            <span className="w-5 font-bold text-ink">{t.rank}</span>
            <span className="flex-1 text-ink-soft">Top earner</span>
            <span className="text-ink-faint">{formatCompact(t.views)} views</span>
            <span className="w-20 text-right font-bold text-ink">{formatMoney(t.amount)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function JoinButton({ campaignId, onJoined }: { campaignId: string; onJoined: () => void }) {
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleJoin() {
    setJoining(true);
    setError(null);
    try {
      await call(joinCampaignInPlace(campaignId));
      onJoined();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not join campaign.");
    } finally {
      setJoining(false);
    }
  }

  return (
    <div className="space-y-2">
      {error && (
        <p role="alert" className="rounded-card border border-status-error/25 bg-status-error/10 px-3 py-2 text-sm text-status-error">
          {error}{" "}
          <Link href="/dashboard/accounts" className="font-semibold underline underline-offset-2">Verify accounts</Link>
        </p>
      )}
      <button type="button" onClick={handleJoin} disabled={joining} className={`${primaryCls} disabled:opacity-60`}>
        {joining ? "Joining…" : "Join campaign"}
      </button>
    </div>
  );
}

/**
 * Logged-out visitors have no clipper account yet, so "Join now" goes
 * straight to Discord (new tab) instead of joining the campaign. The public
 * page only lists joinable or ended campaigns, so those are the two cases.
 */
export function PublicJoin({ campaign, ended, href }: { campaign: Campaign; ended: boolean; href: string }) {
  if (ended) return <p className={quietCls}>Campaign ended</p>;
  return (
    <>
      <a href={href} target="_blank" rel="noopener noreferrer" className={primaryCls}>
        Join now <ArrowUpRight size={15} aria-hidden />
      </a>
      <p className="mt-2 text-center text-xs text-ink-faint">
        New here?{" "}
        {/* Lands on this campaign in the dashboard after sign-up, so the intent survives the detour. */}
        <Link
          href={`/login?next=${encodeURIComponent(`/dashboard/campaigns/${campaign.slug}`)}`}
          className="font-semibold text-ink-soft underline underline-offset-2 hover:text-ink"
        >
          Create your clipper account
        </Link>{" "}
        to post and get paid. Connecting Discord after sign-up adds you to the server too.
      </p>
    </>
  );
}

/** Pops in above "Open campaign" right after joining: confirms it, then says where clips go. */
const NOTICE_ID = "campaign-joined-notice";

function JoinedNotice({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div id={NOTICE_ID} role="status" className="rise relative mb-3 rounded-card border border-status-success/30 bg-status-success/[0.08] p-3 pr-12 text-sm">
      <p className="flex items-center gap-2 font-semibold text-ink">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-status-success text-white" aria-hidden>
          <Check size={12} />
        </span>
        Joined successfully!
      </p>
      <p className="mt-1 leading-relaxed text-ink-soft">
        Open the campaign to read the brief and upload your clips, or submit them in our{" "}
        <a href={discordGo("overlay")} target="_blank" rel="noopener noreferrer" className="font-semibold text-ink underline underline-offset-2">
          Discord
        </a>{" "}
        with <code className="rounded bg-ink/[0.06] px-1 py-0.5 text-xs">/submit</code>.
      </p>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss"
        className="absolute right-1 top-1 flex h-10 w-10 items-center justify-center rounded-full text-ink-faint transition-colors hover:bg-ink/5 hover:text-ink"
      >
        <X size={14} aria-hidden />
      </button>
    </div>
  );
}

/** Ended → none · joined → open · private → apply · paused → none · else join. */
export function PrimaryAction({
  campaign,
  ended,
  onJoined,
}: {
  campaign: Campaign;
  ended: boolean;
  onJoined: (campaignId: string) => void;
}) {
  const [showPrivate, setShowPrivate] = useState(false);
  const [showNotice, setShowNotice] = useState(false);
  const openRef = useRef<HTMLAnchorElement>(null);

  // The Join button is gone after joining: move keyboard focus to its replacement
  // (preventScroll: no jump inside the dialog).
  useEffect(() => {
    if (showNotice) openRef.current?.focus({ preventScroll: true });
  }, [showNotice]);

  function handleJoined() {
    setShowNotice(true);
    onJoined(campaign.id); // the grid flips campaign.isJoined locally, no route refresh
  }

  if (ended) return <p className={quietCls}>Campaign ended</p>;
  if (campaign.isJoined) {
    return (
      <>
        {showNotice && (
          <JoinedNotice
            onDismiss={() => {
              setShowNotice(false);
              openRef.current?.focus({ preventScroll: true }); // the dismiss button is gone
            }}
          />
        )}
        {/* Focus lands here right after joining; describedby makes screen readers read the notice with it. */}
        <Link
          ref={openRef}
          href={`/dashboard/campaigns/${campaign.slug}`}
          aria-describedby={showNotice ? NOTICE_ID : undefined}
          className={primaryCls}
        >
          Open campaign <ArrowUpRight size={15} aria-hidden />
        </Link>
      </>
    );
  }
  if (campaign.status === "private") {
    if (showPrivate) {
      return (
        <p className="py-3 text-center text-sm text-ink-soft">
          Private campaigns are invite-only. You&apos;ll see it here when a brand invites you.
        </p>
      );
    }
    return (
      <button type="button" onClick={() => setShowPrivate(true)} className={primaryCls}>
        Apply for access
      </button>
    );
  }
  if (campaign.status !== "active") return <p className={quietCls}>Not accepting new clippers right now</p>;
  return <JoinButton campaignId={campaign.id} onJoined={handleJoined} />;
}
