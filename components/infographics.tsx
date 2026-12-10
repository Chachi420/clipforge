"use client";

import {
  Briefcase,
  Clapperboard,
  Megaphone,
  ShieldCheck,
  Wallet,
  Clock,
  type LucideIcon,
} from "lucide-react";
import { useInView } from "@/components/motion";

/* ------------------------------------------------------------------ */
/* Explanatory infographics — inline, monochrome, genuinely            */
/* explanatory. No invented stats; everything shown is either the      */
/* documented product mechanism or labeled Illustrative.               */
/* ------------------------------------------------------------------ */

type Node = { icon: LucideIcon; title: string; body: string };

const FLOW_NODES: Node[] = [
  {
    icon: Briefcase,
    title: "Brand",
    body: "Sets the budget and the per-view rate.",
  },
  {
    icon: Megaphone,
    title: "Campaign",
    body: "The brief goes live for clippers.",
  },
  {
    icon: Clapperboard,
    title: "Clipper",
    body: "Posts clips to their own accounts.",
  },
  {
    icon: ShieldCheck,
    title: "Verification",
    body: "Views are pulled from the platforms and checked.",
  },
  {
    icon: Wallet,
    title: "Payout",
    body: "Requested any time, paid within 24 hours.",
  },
];

/**
 * Money-flow diagram — the documented path money takes through
 * Wondeed. Horizontal on desktop, vertical on mobile; the connector
 * line draws itself when scrolled into view.
 */
export function MoneyFlowDiagram() {
  const { ref, inView } = useInView<HTMLDivElement>(0.3);
  return (
    <div ref={ref} className="relative mt-10 md:mt-14">
      {/* Connector — desktop horizontal */}
      <div
        aria-hidden
        className="absolute left-[10%] right-[10%] top-7 hidden h-px bg-white/15 md:block"
      />
      <div
        aria-hidden
        className={`absolute left-[10%] right-[10%] top-7 hidden h-px origin-left bg-white transition-transform duration-1000 ease-smooth md:block ${
          inView ? "scale-x-100" : "scale-x-0"
        }`}
      />
      {/* Connector — mobile vertical */}
      <div
        aria-hidden
        className="absolute bottom-8 left-7 top-8 w-px bg-white/15 md:hidden"
      />
      <div
        aria-hidden
        className={`absolute bottom-8 left-7 top-8 w-px origin-top bg-white transition-transform duration-1000 ease-smooth md:hidden ${
          inView ? "scale-y-100" : "scale-y-0"
        }`}
      />

      <ol className="relative grid gap-10 md:grid-cols-5 md:gap-4">
        {FLOW_NODES.map((n, i) => (
          <li
            key={n.title}
            className={`reveal${inView ? " in" : ""}`}
            style={{ transitionDelay: `${i * 90}ms` }}
          >
            <div className="flex items-center gap-5 md:flex-col md:gap-0 md:text-center">
              <span className="relative z-10 flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-white/25 bg-black text-white">
                <n.icon size={22} aria-hidden />
              </span>
              <div className="md:mt-5">
                <p className="text-sm font-semibold text-white">{n.title}</p>
                <p className="mt-1 max-w-[16rem] text-sm leading-relaxed text-white/60 md:mx-auto">
                  {n.body}
                </p>
              </div>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-10 text-center text-xs text-white/40">
        How the money moves — the actual mechanism, not a metaphor.
      </p>
    </div>
  );
}

const PAYOUT_STAGES: (Node & { when: string })[] = [
  {
    icon: Clapperboard,
    title: "Post and earn",
    body: "Every clip you post collects verified views, checked once a day.",
    when: "Any day",
  },
  {
    icon: Wallet,
    title: "Request payout",
    body: "Press the button on your dashboard once you have $10.",
    when: "When you like",
  },
  {
    icon: ShieldCheck,
    title: "Admin review",
    body: "Every payout is reviewed before money moves.",
    when: "After you ask",
  },
  {
    icon: Clock,
    title: "Money sent",
    body: "To your UPI, PayPal or crypto wallet.",
    when: "Within 24 hours",
  },
];

/** The four steps of a payout request. */
export function PayoutTimeline() {
  const { ref, inView } = useInView<HTMLDivElement>(0.3);
  return (
    <div ref={ref}>
      <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PAYOUT_STAGES.map((s, i) => (
          <li
            key={s.title}
            className={`reveal${inView ? " in" : ""} rounded-card border border-line/10 p-5`}
            style={{ transitionDelay: `${i * 80}ms` }}
          >
            <div className="flex items-center justify-between">
              <s.icon size={20} className="text-ink" aria-hidden />
              <span className="text-xs sm:text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
                {s.when}
              </span>
            </div>
            <p className="mt-4 font-semibold text-ink">{s.title}</p>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{s.body}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
