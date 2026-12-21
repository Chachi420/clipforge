"use client";
import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Check, Lock, X } from "lucide-react";
import BudgetProgress from "./BudgetProgress";
import CampaignCover from "./CampaignCover";
import { PaidOut, PrimaryAction, PublicJoin, TopEarners, type OverviewState } from "./campaign-overlay-sections";
import { cardEl, isEnded, requirementLines, statusLabel } from "./campaign-meta";
import { getCampaignOverview } from "@/lib/campaign-overview";
import { formatCompact } from "@/lib/format";
import type { Campaign } from "@/lib/types";

/** Shared with CampaignGrid: the card and this panel morph between each other. */
export const OVERLAY_TRANSITION_NAME = "campaign-card";

/**
 * Aggregates load only once the overlay opens (the list never fetches them).
 * Disabled on public pages: the stats action needs a session, and those
 * routes don't run the middleware that refreshes it.
 */
function useOverview(slug: string, enabled: boolean): OverviewState {
  const [state, setState] = useState<OverviewState>({ status: "loading" });
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    getCampaignOverview(slug)
      .then((data) => live && setState(data ? { status: "ready", data } : { status: "error" }))
      .catch(() => live && setState({ status: "error" }));
    return () => {
      live = false;
    };
  }, [slug, enabled]);
  return state;
}

/**
 * Escape to close, page scroll locked, focus moved in on open and back to
 * the card on close. onClose is read through a ref so a parent re-render
 * (e.g. the list refreshing after a join) doesn't re-run this and move focus.
 */
function useDialogChrome(slug: string, onClose: () => void, focusRef: RefObject<HTMLElement>) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCloseRef.current();
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    focusRef.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      cardEl(slug)?.focus({ preventScroll: true });
    };
  }, [slug, focusRef]);
}

function StatusLine({ campaign, ended }: { campaign: Campaign; ended: boolean }) {
  const isPrivate = campaign.status === "private";
  const dotCls = ended ? "bg-ink-faint" : campaign.status === "active" ? "bg-status-success" : "bg-status-warning";
  return (
    <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-soft">
      <span className={`h-2 w-2 rounded-full ${dotCls}`} aria-hidden />
      {/* statusLabel already says "Private" for private campaigns; show it once, with the lock. */}
      {(ended || !isPrivate) && <span>{ended ? "Ended" : statusLabel(campaign)}</span>}
      {isPrivate && (
        <span className="flex items-center gap-1"><Lock size={11} aria-hidden /> Private</span>
      )}
    </p>
  );
}

function Requirements({ campaign, ended, titleId }: { campaign: Campaign; ended: boolean; titleId: string }) {
  const showBrief = campaign.isJoined && campaign.rules.trim().length > 0;
  return (
    <section aria-labelledby={`${titleId}-req`} className="space-y-3">
      <h3 id={`${titleId}-req`} className="micro-label">Requirements</h3>
      <ul className="space-y-2">
        {requirementLines(campaign).map((line) => (
          <li key={line} className="flex gap-2 text-sm text-ink">
            <Check size={16} className="mt-0.5 shrink-0 text-ink-soft" aria-hidden /> {line}
          </li>
        ))}
      </ul>
      {showBrief && <p className="line-clamp-6 whitespace-pre-line text-sm text-ink-soft">{campaign.rules}</p>}
      {!campaign.isJoined && !ended && (
        <p className="text-xs text-ink-faint">The full brief and rules open after you join.</p>
      )}
    </section>
  );
}

export default function CampaignOverlay({
  campaign,
  onClose,
  onJoined,
  joinHref,
}: {
  campaign: Campaign;
  onClose: () => void;
  /** Called after a successful join, so the grid can mark the campaign joined locally. */
  onJoined: (campaignId: string) => void;
  /** Public page: "Join now" links here (Discord) instead of joining, and stats are hidden. */
  joinHref?: string;
}) {
  const overview = useOverview(campaign.slug, !joinHref);
  const closeRef = useRef<HTMLButtonElement>(null);
  useDialogChrome(campaign.slug, onClose, closeRef);
  const ended = isEnded(campaign);
  const titleId = `campaign-overlay-${campaign.id}`;
  const blurb = ended
    ? `This campaign has ended.${joinHref ? "" : " Final results are below."}`
    : joinHref
      ? `${campaign.category} · sign up to see the rate and budget.`
      : `${campaign.category} · earn $${formatCompact(campaign.ratePer100k)} per 100K verified views.`;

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
              <StatusLine campaign={campaign} ended={ended} />
              <h2 id={titleId} className="display text-2xl font-bold text-ink sm:text-3xl">{campaign.name}</h2>
              <p className="text-sm text-ink-soft">{blurb}</p>
            </header>
            <BudgetProgress campaign={campaign} />
            {!joinHref && <PaidOut campaign={campaign} overview={overview} ended={ended} />}
            <Requirements campaign={campaign} ended={ended} titleId={titleId} />
            {!joinHref && <TopEarners overview={overview} ended={ended} />}
          </div>
        </div>

        <div className="border-t border-line/10 bg-paper px-5 pt-3 sm:px-8" style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
          {joinHref ? (
            <PublicJoin campaign={campaign} ended={ended} href={joinHref} />
          ) : (
            <PrimaryAction campaign={campaign} ended={ended} onJoined={onJoined} />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
