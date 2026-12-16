import type { Metadata } from "next";
import { BarChart3, Check, Gauge, HandCoins, Users } from "lucide-react";
import MarketingNav from "@/components/MarketingNav";
import { BOOK_CALL_URL, BookCallCta } from "@/components/BookCallCta";
import { Faq, MarketingFooter } from "@/components/marketing";
import { Reveal } from "@/components/motion";
import { ClipWall } from "@/components/showcase";

export const metadata: Metadata = {
  title: "Clipping Campaigns for Brands: Pay Per View | Wondeed",
  description:
    "Run clipping campaigns and pay only for verified views. Set your rate, cap your budget, and track every clip on a live dashboard.",
  alternates: { canonical: "/brands" },
};

const STEPS = [
  {
    n: "01",
    title: "Brief",
    body: "Tell us the goal, the content you want clipped, your budget, and the per-view rate you're comfortable with.",
  },
  {
    n: "02",
    title: "Managed",
    body: "Clippers post across Reels and Shorts. Our team approves every clip before its views count.",
  },
  {
    n: "03",
    title: "Track",
    body: "A live dashboard shows verified views, spend versus your hard cap, and which clips are driving reach.",
  },
];

const WHY = [
  {
    icon: HandCoins,
    title: "Pay per verified view",
    body: "You pay for reach that actually happened — not per post, not per follower, not per promise.",
  },
  {
    icon: Gauge,
    title: "Budget hard caps",
    body: "Set the budget up front. The campaign stops at your cap, so you never overspend.",
  },
  {
    icon: Users,
    title: "Rates that attract talent",
    body: "You propose the per-view rate, and above-market rates pull in the clippers who can actually move the needle.",
  },
  {
    icon: BarChart3,
    title: "Live analytics",
    body: "Watch verified views and spend in real time, clip by clip, instead of waiting for a post-campaign report.",
  },
];

/* Honest comparison — describes typical sponsored-post buying as it
   actually works, against Wondeed's documented mechanics. No strawmen. */
const OLD_WAY = [
  { title: "Pay a flat fee per post", body: "The price is locked before anyone knows the reach." },
  { title: "Reach is a hope", body: "You find out what a post did after it goes live." },
  { title: "Reports come later", body: "A recap deck after the campaign ends." },
  { title: "Budgets are lump sums", body: "Negotiated up front, spent whether it works or not." },
];

const WONDEED_WAY = [
  { title: "Pay per verified view", body: "The rate is set by you, published before anyone posts." },
  { title: "Reach is the product", body: "You only pay for views that actually happened." },
  { title: "Live dashboard", body: "Every clip, its views, and your spend — right now." },
  { title: "Budget cap, no fee on top", body: "Set it once. The campaign pauses when spend reaches it." },
];

const FAQ_ITEMS = [
  { q: "How much does it cost?", a: "You set the budget and the per-view rate — priced per 100K verified views — with a hard cap. There is no fixed pricing: you spend exactly what you approve, and the campaign never goes over your cap." },
  { q: "Do I need to manage anything?", a: "No — campaigns are managed. You submit a brief, we run it with the clipper community, and you watch results on a live dashboard. You can check in any time, but there is nothing you have to operate." },
  { q: "How are views verified?", a: "View counts are read straight from the platforms, never self-reported. Our team approves every clip before its views count, can pause a suspicious one, and reviews every payout request before money is sent." },
];

const TRUST_ROW = ["Pay per verified view", "Budget caps", "Cancel anytime"];

export default function BrandsLanding() {
  return (
    <div className="min-h-screen text-ink">
      <MarketingNav bookCallHref={BOOK_CALL_URL} />

      <main>
        {/* Hero — real clips drifting behind the headline (same wall as home) */}
        <section className="relative isolate overflow-hidden">
        <ClipWall clips={[]} />
        <div className="relative mx-auto max-w-site px-6 py-12 text-center md:py-24">
          <Reveal immediate as="p" className="micro-label">
            For brands
          </Reveal>
          <Reveal immediate as="h1" delay={80} className="display mx-auto mt-6 max-w-4xl text-[clamp(2.75rem,8vw,5.5rem)] leading-[0.95]">
            Turn your content into a wall of clips.
          </Reveal>
          <Reveal immediate as="p" delay={160} className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-ink-soft">
            Tell us the goal. We run the campaign. You pay only for verified views.
          </Reveal>
          <Reveal immediate delay={240} className="mt-10 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
            <BookCallCta className="glass-btn-primary min-h-[52px] px-9 py-4 text-base" />
          </Reveal>
          <Reveal immediate delay={300} as="ul" className="mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-3">
            {TRUST_ROW.map((t) => (
              <li key={t} className="flex items-center gap-2 text-sm text-ink-faint">
                <Check size={16} className="text-ink" aria-hidden /> {t}
              </li>
            ))}
          </Reveal>
        </div>
        </section>

        {/* Steps — heading pinned left, glass step cards right */}
        <section aria-labelledby="brand-steps" className="mx-auto max-w-site px-6 py-10 md:py-16">
          <div className="grid gap-10 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-16">
            <div className="md:sticky md:top-24 md:self-start">
              <Reveal as="p" className="micro-label">
                How it works
              </Reveal>
              <Reveal as="h2" delay={80} id="brand-steps" className="display mt-4 text-[clamp(2rem,5vw,3.5rem)]">
                You brief. We run it. You track.
              </Reveal>
              <Reveal delay={160} className="mt-8">
                <BookCallCta className="glass-btn-primary min-h-[48px] px-7 py-3 text-sm" iconSize={16} />
              </Reveal>
            </div>
            <ol className="grid gap-4">
              {STEPS.map((s, i) => (
                <Reveal key={s.n} as="li" delay={i * 70} className="rounded-card border border-line/10 bg-surface p-6 md:p-7">
                  <div className="flex gap-5">
                    <span
                      aria-hidden
                      className="glass flex h-12 w-12 shrink-0 items-center justify-center rounded-full font-display text-lg font-semibold text-ink"
                    >
                      {s.n}
                    </span>
                    <div className="min-w-0">
                      <h3 className="display text-2xl">{s.title}</h3>
                      <p className="mt-2 leading-relaxed text-ink-soft">{s.body}</p>
                    </div>
                  </div>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        {/* Why — editorial list */}
        <section aria-labelledby="brand-why" className="mx-auto max-w-site px-6 py-10 md:py-16">
          <Reveal as="p" className="micro-label">
            Why Wondeed
          </Reveal>
          <Reveal as="h2" delay={80} id="brand-why" className="display mt-4 text-[clamp(2rem,5vw,3.5rem)]">
            Reach you can audit.
          </Reveal>
          {/* Glass cards (were hard-coded black cells — black tiles in light mode). */}
          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            {WHY.map((w, i) => (
              <Reveal key={w.title} delay={i * 60} className="rounded-card border border-line/10 bg-surface p-6 md:p-8">
                <span aria-hidden className="glass flex h-11 w-11 items-center justify-center rounded-full text-ink">
                  <w.icon size={20} />
                </span>
                <h3 className="display mt-5 text-xl">{w.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{w.body}</p>
              </Reveal>
            ))}
          </div>
        </section>

        {/* Old way vs Wondeed — one honest comparison */}
        <section aria-labelledby="brand-compare" className="mx-auto max-w-site px-6 py-10 md:py-16">
          <Reveal as="p" className="micro-label">
            Why switch
          </Reveal>
          <Reveal as="h2" delay={80} id="brand-compare" className="display mt-4 max-w-2xl text-[clamp(2rem,5vw,3.5rem)]">
            Stop buying posts. Start buying views.
          </Reveal>
          <div className="mt-10 grid gap-6 md:grid-cols-2">
            <Reveal delay={120} className="rounded-card border border-line/10 p-8">
              <p className="text-xs sm:text-[11px] font-semibold uppercase tracking-[0.2em] text-ink-faint">
                The old way
              </p>
              <ul className="mt-6 space-y-6">
                {OLD_WAY.map((r) => (
                  <li key={r.title}>
                    <p className="font-semibold text-ink-soft">{r.title}</p>
                    <p className="mt-1 text-sm leading-relaxed text-ink-faint">{r.body}</p>
                  </li>
                ))}
              </ul>
            </Reveal>
            <Reveal delay={200} className="rounded-card border border-ink bg-surface p-8">
              <p className="text-xs sm:text-[11px] font-semibold uppercase tracking-[0.2em] text-ink">
                Wondeed
              </p>
              <ul className="mt-6 space-y-6">
                {WONDEED_WAY.map((r) => (
                  <li key={r.title} className="flex items-start gap-3">
                    <Check size={18} className="mt-0.5 shrink-0 text-ink" aria-hidden />
                    <div>
                      <p className="font-semibold text-ink">{r.title}</p>
                      <p className="mt-1 text-sm leading-relaxed text-ink-soft">{r.body}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>
          <Reveal delay={260} className="mt-10 flex flex-col items-center gap-4 text-center sm:flex-row sm:justify-center">
            <p className="text-ink-soft">See what a views-based campaign looks like for your brand.</p>
            <BookCallCta className="glass-btn-primary min-h-[48px] px-7 py-3 text-sm" iconSize={16} />
          </Reveal>
        </section>

        {/* FAQ */}
        <section aria-labelledby="brand-faq" className="mx-auto max-w-3xl px-6 py-10 md:py-16">
          <Reveal as="h2" id="brand-faq" className="display text-center text-[clamp(2rem,5vw,3.5rem)]">
            Questions, answered
          </Reveal>
          <Reveal delay={100} className="mt-10">
            <Faq items={FAQ_ITEMS} />
          </Reveal>
        </section>

        {/* Talk to us — FAQ follow-up: book an intro call (Calendly) */}
        <section aria-labelledby="brand-talk" className="mx-auto max-w-3xl px-6 py-10 md:py-16">
          <Reveal className="rounded-card border border-line/10 bg-surface px-6 py-10 text-center md:px-12 md:py-14">
            <p className="micro-label">Talk to us</p>
            <h2 id="brand-talk" className="display mx-auto mt-4 max-w-xl text-[clamp(1.75rem,4vw,2.75rem)]">
              Still have questions?
            </h2>
            <p className="mx-auto mt-4 max-w-md leading-relaxed text-ink-soft">
              Book an intro call and the team will walk you through rates, budgets and what a
              campaign could look like for your brand.
            </p>
            <div className="mt-8 flex justify-center">
              <BookCallCta className="glass-btn-primary min-h-[52px] px-8 py-4 text-base" />
            </div>
          </Reveal>
        </section>

        {/* Final CTA — black */}
        <section className="bg-black py-14 text-center text-white md:py-28">
          <div className="mx-auto max-w-site px-6">
            <Reveal as="h2" className="display mx-auto max-w-3xl text-[clamp(2.5rem,7vw,5rem)] leading-[1.0] text-white">
              Buy reach, not promises.
            </Reveal>
            <Reveal as="p" delay={100} className="mx-auto mt-6 max-w-xl leading-relaxed text-white/60">
              Book an intro call, plan the campaign with the team, then watch
              verified views roll in on a live dashboard without spending more than your cap.
            </Reveal>
            <Reveal delay={180} className="mt-10">
              <BookCallCta className="glass-btn-primary glass-light min-h-[52px] px-9 py-4 text-base" />
            </Reveal>
          </div>
        </section>
      </main>

      <MarketingFooter />
    </div>
  );
}
