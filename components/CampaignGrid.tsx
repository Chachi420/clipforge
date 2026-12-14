"use client";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import CampaignCard from "./CampaignCard";
import ScrollRow from "./ScrollRow";
import CampaignOverlay, { OVERLAY_TRANSITION_NAME } from "./CampaignOverlay";
import { cardEl } from "./campaign-meta";
import type { Campaign } from "@/lib/types";

const PARAM = "campaign";
const DEFAULT_COLUMNS = "sm:grid-cols-2 xl:grid-cols-3";

type Props = {
  campaigns: Campaign[];
  fundedBrandIds?: string[];
  /** Responsive column classes; replaces the default rather than adding to it. */
  columns?: string;
  /** Public page: the overlay's join button links here (Discord). See CampaignOverlay. */
  joinHref?: string;
  /** Dashboard home: one sideways-scrolling row of equal cards; ignores `columns`. */
  compact?: boolean;
};

type ViewTransition = { ready: Promise<void>; finished: Promise<void> };
type ViewTransitionDoc = Document & { startViewTransition?: (update: () => void) => ViewTransition };

/**
 * Runs a DOM update as a View Transition with the card and the overlay panel
 * sharing one transition name, so the card grows into the panel (and back).
 * Falls back to an instant update when unsupported or reduced motion is on.
 */
function morph(card: HTMLElement | null, opening: boolean, update: () => void) {
  const doc = document as ViewTransitionDoc;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!doc.startViewTransition || reduced || !card) {
    update();
    return;
  }
  // Only one element may hold the name in each snapshot: the card before
  // opening / after closing, the overlay panel the rest of the time.
  if (opening) card.style.viewTransitionName = OVERLAY_TRANSITION_NAME;
  const t = doc.startViewTransition(() => {
    card.style.viewTransitionName = opening ? "" : OVERLAY_TRANSITION_NAME;
    flushSync(update);
  });
  // A skipped transition (e.g. duplicate names) rejects these; the update still ran.
  t.ready.catch(() => {});
  t.finished.catch(() => {}).finally(() => {
    card.style.viewTransitionName = "";
  });
}

/** Current URL with ?campaign= set or removed, keeping any other params. */
function urlWith(pathname: string, slug: string | null): string {
  const params = new URLSearchParams(window.location.search);
  if (slug) params.set(PARAM, slug);
  else params.delete(PARAM);
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

function Grid({ campaigns, fundedBrandIds = [], columns = DEFAULT_COLUMNS, joinHref, compact, openSlug }: Props & { openSlug: string | null }) {
  const pathname = usePathname();
  // Set synchronously inside the transition so the snapshot has the panel;
  // Next applies pushState in a React transition, which would land too late.
  // The URL drives it on load (deep link) and on Back / Forward.
  const [shown, setShown] = useState<string | null>(null);
  const closing = useRef(false);
  // Joined from the overlay during this visit. Applied locally so the card and
  // the overlay switch at once: refreshing the route instead remounted the
  // page (and the overlay, dropping its "Joined" notice) behind the overlay.
  // Once the overlay is gone the route is refreshed (below), so the rest of the
  // page and other cached dashboard pages stop showing "not joined".
  const [joinedIds, setJoinedIds] = useState<ReadonlySet<string>>(() => new Set());
  const router = useRouter();
  const needsRefresh = useRef(false);
  const markJoined = (id: string) => {
    needsRefresh.current = true;
    setJoinedIds((prev) => new Set(prev).add(id));
  };
  const refreshAfterJoin = useCallback(() => {
    if (!needsRefresh.current) return;
    needsRefresh.current = false;
    router.refresh();
  }, [router]);
  // Left through "Open campaign" instead of closing the overlay.
  useEffect(() => refreshAfterJoin, [refreshAfterJoin]);
  const list = joinedIds.size === 0 ? campaigns : campaigns.map((c) => (joinedIds.has(c.id) ? { ...c, isJoined: true } : c));
  useEffect(() => {
    closing.current = false;
    setShown(openSlug);
    // After the URL has dropped ?campaign=, or the refresh would fetch the old one.
    if (!openSlug) refreshAfterJoin();
  }, [openSlug, refreshAfterJoin]);
  // Deep links to a slug that isn't in this list (pending, removed, typo) are ignored.
  const open = shown ? list.find((c) => c.slug === shown) ?? null : null;

  const handleOpen = (c: Campaign) => {
    morph(cardEl(c.slug), true, () => {
      setShown(c.slug);
      // Next 14.1+ syncs native pushState with useSearchParams.
      window.history.pushState({ campaignOverlay: true }, "", urlWith(pathname, c.slug));
    });
  };

  const handleClose = useCallback(() => {
    // Guard double close (key repeat, second click before popstate): a second
    // history.back() would leave the page.
    if (!open || closing.current) return;
    closing.current = true;
    const slug = open.slug;
    // Opened from a link, its card can be out of sight in the scrolling row.
    cardEl(slug)?.scrollIntoView({ inline: "nearest", block: "nearest" });
    morph(cardEl(slug), false, () => setShown(null));
    // Opened from a card: step back so Back doesn't land on a dead entry.
    // Opened from a deep link: drop the param. State must be null (not the
    // current Next state) or Next skips syncing its router to the new URL.
    if (window.history.state?.campaignOverlay) window.history.back();
    else window.history.replaceState(null, "", urlWith(pathname, null));
  }, [open, pathname]);

  const funded = new Set(fundedBrandIds);
  const cards = list.map((c) => (
    <CampaignCard key={c.id} campaign={c} funded={funded.has(c.brandId ?? "")} hideMoney={Boolean(joinHref)} compact={compact} onOpen={handleOpen} />
  ));
  return (
    <>
      {compact ? <ScrollRow>{cards}</ScrollRow> : <div className={`grid gap-4 ${columns}`}>{cards}</div>}
      {open && <CampaignOverlay key={open.slug} campaign={open} onClose={handleClose} onJoined={markJoined} joinHref={joinHref} />}
    </>
  );
}

function GridWithUrl(props: Props) {
  const openSlug = useSearchParams().get(PARAM);
  return <Grid {...props} openSlug={openSlug} />;
}

/** Campaign cards plus the expand-in-place overlay; open state lives in ?campaign=<slug>. */
export default function CampaignGrid(props: Props) {
  return (
    <Suspense fallback={<Grid {...props} openSlug={null} />}>
      <GridWithUrl {...props} />
    </Suspense>
  );
}
