"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { usePathname, useSearchParams } from "next/navigation";
import CampaignCard from "./CampaignCard";
import CampaignOverlay, { OVERLAY_TRANSITION_NAME } from "./CampaignOverlay";
import type { Campaign } from "@/lib/types";

const PARAM = "campaign";

type Props = {
  campaigns: Campaign[];
  fundedBrandIds?: string[];
  className?: string;
};

type ViewTransitionDoc = Document & {
  startViewTransition?: (update: () => void) => { finished: Promise<void> };
};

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
  t.finished.finally(() => {
    card.style.viewTransitionName = "";
  });
}

const cardEl = (slug: string) =>
  document.querySelector<HTMLElement>(`[data-campaign-card="${CSS.escape(slug)}"]`);

function Grid({ campaigns, fundedBrandIds = [], className = "", openSlug }: Props & { openSlug: string | null }) {
  const pathname = usePathname();
  // Set synchronously inside the transition so the snapshot has the panel;
  // Next applies pushState in a React transition, which would land too late.
  // The URL drives it on load (deep link) and on Back / Forward.
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => setShown(openSlug), [openSlug]);
  // Deep links to a slug that isn't in this list (pending, removed, typo) are ignored.
  const open = shown ? campaigns.find((c) => c.slug === shown) ?? null : null;

  const handleOpen = (c: Campaign) => {
    morph(cardEl(c.slug), true, () => setShown(c.slug));
    // Next 14.1+ syncs native pushState with useSearchParams.
    window.history.pushState({ campaignOverlay: true }, "", `${pathname}?${PARAM}=${encodeURIComponent(c.slug)}`);
  };

  const handleClose = useCallback(() => {
    if (!open) return;
    const slug = open.slug;
    morph(cardEl(slug), false, () => setShown(null));
    // Opened from a card: step back so Back doesn't land on a dead entry.
    // Opened from a deep link: just drop the param.
    if (window.history.state?.campaignOverlay) window.history.back();
    else window.history.replaceState(window.history.state, "", pathname);
  }, [open, pathname]);

  const funded = new Set(fundedBrandIds);
  return (
    <>
      <div className={`grid gap-4 sm:grid-cols-2 xl:grid-cols-3 ${className}`}>
        {campaigns.map((c) => (
          <CampaignCard key={c.id} campaign={c} funded={funded.has(c.brandId ?? "")} onOpen={handleOpen} />
        ))}
      </div>
      {open && <CampaignOverlay key={open.slug} campaign={open} onClose={handleClose} />}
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
