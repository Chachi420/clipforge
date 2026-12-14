"use client";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import Header from "@/components/Header";
import CampaignGrid from "@/components/CampaignGrid";
import { Button, Dialog, EmptyState } from "@/components/ui";
import { CAMPAIGN_RULES, HOW_IT_WORKS } from "@/lib/content";
import type { Campaign } from "@/lib/types";

const BANNER_KEY = "wondeed-campaigns-banner";

export default function CampaignsExplorer({ initial }: { initial: Campaign[] | null }) {
  const [showRules, setShowRules] = useState(false);
  const [showHow, setShowHow] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(true); // default hidden until storage check

  useEffect(() => {
    try {
      setBannerDismissed(localStorage.getItem(BANNER_KEY) === "1");
    } catch {
      setBannerDismissed(false);
    }
  }, []);

  function dismissBanner() {
    setBannerDismissed(true);
    try {
      localStorage.setItem(BANNER_KEY, "1");
    } catch {
      /* storage unavailable — banner returns next visit */
    }
  }

  return (
    <>
      <Header title="Campaigns" subtitle={initial ? `${initial.length} campaign${initial.length === 1 ? "" : "s"}` : undefined} />
      <div className="px-4 py-6 sm:px-8 sm:py-8">
        {/* Newcomer banner — dismissible, stays dismissed */}
        {!bannerDismissed && (
          // Phones: text above the buttons (side by side squeezed the text
          // into a narrow column and pushed the buttons past the card edge).
          <div className="relative mb-6 flex flex-col gap-3 rounded-card border border-line/10 bg-surface px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="pr-10 text-sm text-ink-soft sm:pr-0">New to campaigns? Learn how they work before you join.</p>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button variant="outline" onClick={() => setShowRules(true)}>Campaign rules</Button>
              <Button variant="outline" onClick={() => setShowHow(true)}>How it works</Button>
              <button
                type="button"
                onClick={dismissBanner}
                aria-label="Dismiss"
                className="absolute right-2 top-2 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-ink-faint transition-colors hover:bg-ink/5 hover:text-ink sm:static"
              >
                <X size={16} aria-hidden />
              </button>
            </div>
          </div>
        )}

        {/* Campaign grid */}
        {!initial ? (
          <p className="text-sm text-ink-soft">We couldn&apos;t load the campaigns. Refresh the page to try again.</p>
        ) : initial.length > 0 ? (
          <CampaignGrid campaigns={initial} />
        ) : (
          <EmptyState
            title="No campaigns yet"
            body="New campaigns appear here as soon as brands launch them. Check back soon."
          />
        )}
      </div>

      {showRules && (
        <Dialog title="Campaign rules" subtitle="Read these before you post" onClose={() => setShowRules(false)}>
          <ol className="list-decimal space-y-3 pl-5 text-sm text-ink-soft">
            {CAMPAIGN_RULES.map((r, i) => <li key={i}>{r}</li>)}
          </ol>
          <div className="mt-6"><Button className="w-full" onClick={() => setShowRules(false)}>I understand</Button></div>
        </Dialog>
      )}

      {showHow && (
        <Dialog title="How campaigns work" onClose={() => setShowHow(false)} wide>
          <div className="grid gap-4 md:grid-cols-2">
            {HOW_IT_WORKS.map((h) => (
              <div key={h.title} className="rounded-card border border-line/10 p-4">
                <div className="font-bold text-ink">{h.title}</div>
                <p className="mt-1.5 text-sm text-ink-soft">{h.body}</p>
              </div>
            ))}
          </div>
          <div className="mt-6"><Button className="w-full" onClick={() => setShowHow(false)}>Got it</Button></div>
        </Dialog>
      )}
    </>
  );
}
