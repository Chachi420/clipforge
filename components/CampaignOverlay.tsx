"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowUpRight, Check, Eye, Lock, Users, X } from "lucide-react";
import { ProgressBar } from "./ui";
import CampaignCover from "./CampaignCover";
import { PlatformChips, chipCls, isEnded, requirementLines, statusLabel } from "./campaign-meta";
import { getCampaignOverview } from "@/lib/campaign-overview";
import type { CampaignOverview } from "@/lib/campaign-overview-math";
import { joinCampaign } from "@/lib/eligibility";
import { formatCompact, formatMoney } from "@/lib/format";
import type { Campaign } from "@/lib/types";

/** Shared with CampaignGrid: the card and this panel morph between each other. */
export const OVERLAY_TRANSITION_NAME = "campaign-card";

type Stats = CampaignOverview | null | "loading";

export default function CampaignOverlay({ campaign, onClose }: { campaign: Campaign; onClose: () => void }) {
  const [stats, setStats] = useState<Stats>("loading");
  const closeRef = useRef<HTMLButtonElement>(null);
  const ended = isEnded(campaign);
  const titleId = `campaign-overlay-${campaign.id}`;

  // Load aggregates only now that the overlay is open.
  useEffect(() => {
    let live = true;
    setStats("loading");
    getCampaignOverview(campaign.slug)
      .then((s) => live && setStats(s))
      .catch(() => live && setStats(null));
    return () => {
      live = false;
    };
  }, [campaign.slug]);

  // Escape, scroll lock, focus in on open and back to the card on close.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus({ preventScroll: true });
    const slug = campaign.slug;
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      document.querySelector<HTMLElement>(`[data-campaign-card="${CSS.escape(slug)}"]`)?.focus({ preventScroll: true });
    };
  }, [campaign.slug, onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        style={{ viewTransitionName: OVERLAY_TRANSITION_NAME }}
        className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-paper sm:h-auto sm:max-h-[90dvh] sm:max-w-3xl sm:rounded-card sm:border sm:border-line/10"
      >
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-3 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition-colors hover:bg-black/80"
          style={{ top: "max(0.75rem, env(safe-area-inset-top))" }}
        >
          <X size={18} aria-hidden />
        </button>

        <div className="flex-1 overflow-y-auto overscroll-contain">
          <div className="relative aspect-video w-full">
            <CampaignCover campaign={campaign} eager />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-paper to-transparent" />
          </div>

          <div className="space-y-6 px-5 pb-6 sm:px-8">
            <header className="space-y-2">
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <span className={`h-2 w-2 rounded-full ${ended ? "bg-ink-faint" : campaign.status === "active" ? "bg-status-success" : "bg-status-warning"}`} aria-hidden />
                {ended ? "Ended" : statusLabel(campaign)}
                {campaign.status === "private" && (
                  <span className="flex items-center gap-1"><Lock size={11} aria-hidden /> Private</span>
                )}
              </p>
              <h2 id={titleId} className="display text-2xl font-bold text-ink sm:text-3xl">{campaign.name}</h2>
              <p className="text-sm text-ink-soft">
                {ended
                  ? "This campaign has ended. Final results are below."
                  : `${campaign.category} · earn $${formatCompact(campaign.ratePer100k)} per 100K verified views.`}
              </p>
            </header>

            <PaidOut campaign={campaign} stats={stats} ended={ended} />

            <section aria-labelledby={`${titleId}-req`}>
              <h3 id={`${titleId}-req`} className="micro-label mb-2">Requirements</h3>
              <ul className="space-y-2">
                {requirementLines(campaign).map((line) => (
                  <li key={line} className="flex gap-2 text-sm text-ink">
                    <Check size={16} className="mt-0.5 shrink-0 text-ink-soft" aria-hidden /> {line}
                  </li>
                ))}
              </ul>
              {!campaign.isJoined && !ended && (
                <p className="mt-2 text-xs text-ink-faint">The full brief and rules open after you join.</p>
              )}
            </section>

            <TopEarners stats={stats} ended={ended} />
          </div>
        </div>

        <div
          className="border-t border-line/10 bg-paper px-5 pt-3 sm:px-8"
          style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
        >
          <PrimaryAction campaign={campaign} ended={ended} />
        </div>
      </div>
    </div>,
    document.body
  );
}

function PaidOut({ campaign, stats, ended }: { campaign: Campaign; stats: Stats; ended: boolean }) {
  if (stats === "loading") {
    return <div className="h-20 animate-pulse rounded-card bg-ink/[0.06]" aria-busy="true" aria-label="Loading stats" />;
  }
  if (!stats) return <p className="text-sm text-ink-faint">Stats unavailable right now.</p>;
  // Budget cap when the brand set one, else what clippers have earned so far.
  const cap = campaign.budgetCap && campaign.budgetCap > 0 ? campaign.budgetCap : null;
  const target = cap ?? stats.totalEarned;
  const pct = target > 0 ? (stats.paidOut / target) * 100 : 0;
  // Never claim "fully paid" when nothing was paid ($0 of $0).
  const fullyPaid = stats.paidOut > 0 && stats.paidOut >= target;
  const soFar = ended ? "" : " so far";
  const paidDetail = cap
    ? `of ${formatMoney(cap)} budget paid to clippers${soFar}`
    : target > 0
      ? `paid of ${formatMoney(target)} earned by clippers${soFar}`
      : `paid to clippers${soFar}`;
  return (
    <section className="space-y-3" aria-label="Campaign stats">
      <div>
        <ProgressBar pct={pct} />
        <div className="tnum mt-1.5 flex flex-wrap justify-between gap-x-3 text-sm">
          <span className="text-ink">
            <span className="font-bold">{formatMoney(stats.paidOut)}</span>{" "}
            <span className="text-ink-faint">{paidDetail}</span>
          </span>
          {fullyPaid && <span className="font-semibold text-ink">Fully paid out</span>}
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <span className={chipCls}><Users size={12} aria-hidden /> {formatCompact(stats.clipCount)} clips</span>
        <span className={chipCls}><Eye size={12} aria-hidden /> {formatCompact(stats.totalViews)} views</span>
      </div>
      <PlatformChips platforms={campaign.platforms} />
    </section>
  );
}

function TopEarners({ stats, ended }: { stats: Stats; ended: boolean }) {
  if (stats === "loading" || !stats || stats.topEarners.length === 0) return null;
  return (
    <section aria-label="Top earners">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="micro-label">Top earners</h3>
        <span className="micro-label">{ended ? "Final results" : "So far"}</span>
      </div>
      <ol className="divide-y divide-line/10 rounded-card border border-line/10">
        {stats.topEarners.map((t) => (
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

const primaryCls = "glass-btn-primary flex min-h-[48px] w-full items-center justify-center gap-2 text-sm";

function PrimaryAction({ campaign, ended }: { campaign: Campaign; ended: boolean }) {
  const [joined, setJoined] = useState(!!campaign.isJoined);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPrivate, setShowPrivate] = useState(false);
  const href = `/dashboard/campaigns/${campaign.slug}`;

  if (ended) return <p className="py-3 text-center text-sm font-semibold text-ink-faint">Campaign ended</p>;
  if (joined) {
    return (
      <Link href={href} className={primaryCls}>
        Open campaign <ArrowUpRight size={15} aria-hidden />
      </Link>
    );
  }
  if (campaign.status === "private") {
    return showPrivate ? (
      <p className="py-3 text-center text-sm text-ink-soft">
        Private campaigns are invite-only. You&apos;ll see it here when a brand invites you.
      </p>
    ) : (
      <button type="button" onClick={() => setShowPrivate(true)} className={primaryCls}>
        Apply for access
      </button>
    );
  }
  if (campaign.status !== "active") {
    return <p className="py-3 text-center text-sm font-semibold text-ink-faint">Not accepting new clippers right now</p>;
  }

  async function handleJoin() {
    setJoining(true);
    setError(null);
    try {
      await joinCampaign(campaign.id);
      setJoined(true);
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
          {error}
        </p>
      )}
      <button type="button" onClick={handleJoin} disabled={joining} className={`${primaryCls} disabled:opacity-60`}>
        {joining ? "Joining…" : "Join campaign"}
      </button>
    </div>
  );
}
