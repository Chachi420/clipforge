"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { placeTip } from "@/lib/tour-place";
import { formatMoney } from "@/lib/format";
import { MIN_PAYOUT_USD } from "@/lib/payout-math";

type Step = { target: string; title: string; body: string };

function tourSteps(needsDiscord: boolean): Step[] {
  return [
    {
      target: "earnings",
      title: "Your earnings",
      body: `What your clips have made. We check views once a day. From ${formatMoney(MIN_PAYOUT_USD)} you can request a payout, and we pay it within 24 hours.`,
    },
    {
      target: "campaigns",
      title: "Pick a campaign",
      body: "Each campaign shows what it pays and where to post. Open one and press Join campaign.",
    },
    {
      target: "upload",
      title: "Submit your clip",
      body: `${needsDiscord ? "Link Discord once, so you can upload. Then post" : "Post"} the clip on your own page, press Upload clips and paste the link.`,
    },
    {
      target: "clips",
      title: "Follow your clips",
      body: "Every clip you submit shows here with its status, views and earnings. We review each one within 24 hours.",
    },
  ];
}

/** The element a step points at: the first visible one, so a phone (where the
 *  side nav is hidden) gets the section on the page instead. */
function targetOf(step: Step): HTMLElement | undefined {
  return Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${step.target}"]`)).find(
    (el) => el.getClientRects().length > 0
  );
}

const RING = 8;

/**
 * First-visit tour. A native modal dialog supplies the focus trap, Escape and
 * an inert page behind; a box-shadow around the target does the dimming.
 * ponytail: "seen" is kept in this browser, per account. Someone with no clips
 * who signs in elsewhere sees it once more there; store it on the profile if
 * that bothers anyone.
 */
export default function DashboardTour({ viewerId, needsDiscord }: { viewerId: string; needsDiscord: boolean }) {
  const key = `wondeed-tour:${viewerId}`;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [index, setIndex] = useState(0);
  const [at, setAt] = useState<{ ring: DOMRect; left: number; top: number } | null>(null);
  const id = useId();
  const step = steps[index];

  useEffect(() => {
    // A link to one campaign opens that campaign; the tour waits for a plain visit.
    if (new URLSearchParams(window.location.search).has("campaign")) return;
    try {
      if (localStorage.getItem(key)) return;
    } catch {
      return; // Storage blocked: it would show on every visit.
    }
    setSteps(tourSteps(needsDiscord).filter(targetOf));
    // Decided once per visit: linking Discord mid-tour must not restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const measure = useCallback(() => {
    const target = step && targetOf(step);
    const tip = tipRef.current;
    if (!target || !tip) return;
    const ring = target.getBoundingClientRect();
    const view = { width: document.documentElement.clientWidth, height: window.innerHeight };
    setAt({ ring, ...placeTip(ring, { width: tip.offsetWidth, height: tip.offsetHeight }, view) });
  }, [step]);

  useEffect(() => {
    const dialog = dialogRef.current;
    const target = step && targetOf(step);
    if (!dialog || !target) return;
    if (!dialog.open) dialog.showModal();
    // Tall targets start at the top, so their heading stays in view.
    target.scrollIntoView({ block: target.offsetHeight > window.innerHeight / 2 ? "start" : "center" });
    measure();
    nextRef.current?.focus({ preventScroll: true });
    // The balance streams in and changes the page height under the tour.
    const resized = new ResizeObserver(measure);
    resized.observe(document.body);
    resized.observe(target);
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      resized.disconnect();
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [step, measure]);

  // Every way out ends here: Skip, the last button and Escape.
  function handleClose() {
    try {
      localStorage.setItem(key, "1");
    } catch {
      /* storage unavailable */
    }
    setSteps([]);
    window.scrollTo({ top: 0 });
  }

  if (!step) return null;
  const close = () => dialogRef.current?.close();
  const last = index === steps.length - 1;

  return (
    <dialog
      ref={dialogRef}
      onClose={handleClose}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-body`}
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-hidden bg-transparent p-0 backdrop:bg-transparent"
    >
      {at && (
        <div
          aria-hidden
          className="absolute rounded-2xl outline outline-2 outline-white"
          style={{
            left: at.ring.left - RING,
            top: at.ring.top - RING,
            width: at.ring.width + RING * 2,
            height: at.ring.height + RING * 2,
            boxShadow: "0 0 0 200vmax rgb(0 0 0 / 0.75)",
          }}
        />
      )}
      <div
        ref={tipRef}
        className="absolute w-[min(21.25rem,calc(100vw-2rem))] rounded-2xl border border-line/25 bg-surface px-5 py-4 text-ink shadow-2xl"
        // Opacity, not visibility, until it is placed: a hidden button cannot take focus.
        style={at ? { left: at.left, top: at.top } : { opacity: 0 }}
      >
        <div className="flex items-center justify-between gap-3 text-sm text-ink-soft">
          <span>
            Step {index + 1} of {steps.length}
          </span>
          <button type="button" onClick={close} className="-mr-2 min-h-[44px] px-2 underline underline-offset-4 hover:text-ink">
            Skip tour
          </button>
        </div>
        <div aria-live="polite">
          <h2 id={`${id}-title`} className="text-lg font-bold">
            {step.title}
          </h2>
          <p id={`${id}-body`} className="mt-1.5 text-sm leading-relaxed text-ink-soft">
            {step.body}
          </p>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3">
          <span aria-hidden className="flex gap-1.5">
            {steps.map((s, i) => (
              <span key={s.target} className={`h-1.5 rounded-full ${i === index ? "w-4 bg-ink" : "w-1.5 bg-ink/30"}`} />
            ))}
          </span>
          <span className="flex items-center gap-1">
            {index > 0 && (
              <button
                type="button"
                onClick={() => setIndex(index - 1)}
                className="min-h-[44px] px-3.5 text-sm font-semibold text-ink-soft hover:text-ink"
              >
                Back
              </button>
            )}
            <button
              ref={nextRef}
              type="button"
              onClick={() => (last ? close() : setIndex(index + 1))}
              className="glass-btn-primary min-h-[44px] px-5 py-2.5 text-sm font-semibold"
            >
              {last ? "Start clipping" : "Next"}
            </button>
          </span>
        </div>
      </div>
    </dialog>
  );
}
