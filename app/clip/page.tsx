import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, ShieldCheck, Trophy, Wallet, Sparkles, BadgeDollarSign } from "lucide-react";
import MarketingNav from "@/components/MarketingNav";
import { Faq, MarketingFooter } from "@/components/marketing";
import { Reveal } from "@/components/motion";
import { CycleTimeline } from "@/components/infographics";
import { EarningsCalculator } from "./calculator";
import { ClipWall } from "@/components/showcase";

export const metadata: Metadata = {
  title: "Wondeed for Clippers — Get Paid Per View",
  description:
    "Post clips for real brand campaigns and earn per verified view. No sign-up fee — payouts via UPI, PayPal, or crypto.",
  alternates: { canonical: "/clip" },
};

const STEPS = [
  {
    n: "01",
    title: "Pick a campaign",
    body: "Browse live briefs from real brands. The rate per 100K views, accepted platforms, and bounties are shown up front — no guessing what a post is worth.",
  },
  {
    n: "02",
    title: "Connect your accounts",
    body: "Link the TikTok, Reels, Shorts, or X accounts you post from. One verification per account: a code in your bio.",
  },
  {
    n: "03",
    title: "Add your payout method",
    body: "UPI, PayPal, or crypto (USDC / USDT). Earnings are calculated at cycle close; admins review before payout.",
  },
  {
    n: "04",
    title: "Post clips",
    body: "Cut clips, post to your connected accounts, paste the links in. Views are pulled straight from the platforms and counted automatically.",
  },
];

const WHY = [
  {
    icon: Sparkles,
    title: "Real brand campaigns",
    body: "Clip for brands running live campaigns with published rates — the brief tells you the rate before you spend an hour editing.",
  },
  {
    icon: BadgeDollarSign,
    title: "Earnings per verified view",
    body: "Every verified view adds to your earnings at the campaign's rate. No flat fees, no exposure-as-payment.",
  },
  {
    icon: Trophy,
    title: "Bounties for standouts",
    body: "Campaigns can attach bounties to specific clips — top performers earn extra on top of per-view pay.",
  },
  {
    icon: Wallet,
    title: "UPI, PayPal, or crypto",
    body: "UPI, USDC / USDT, or PayPal. Add your method once; payouts go there after each monthly cycle.",
  },
  {
    icon: ShieldCheck,
    title: "Viewbot detection",
    body: "Platform data plus bot filtering plus manual review. Fake views don't count — and they don't dilute your rates.",
  },
];

const FAQ_ITEMS = [
  { q: "Is joining free?", a: "Yes — completely free. No sign-up fee, no subscription. Wondeed takes a platform fee from campaign payouts (set per campaign, standard rate 20%) — you keep the rest of the published rate. You join, pick a campaign, and post." },
  { q: "Do I need a big following?", a: "No. Campaigns pay per verified view, not per follower. A sharp clip on a small account earns the same per view as one on a big account." },
  { q: "How much can I earn per clip?", a: "It depends on the campaign's rate and your verified views. Try the calculator above with a real campaign rate to see what your clips could be worth. The calculator shows estimates only — actual earnings depend on campaign rates and verified views." },
  { q: "When do I get paid?", a: "Campaigns pay out in monthly cycles. When a cycle closes, your verified views are converted to earnings at the published rate (after Wondeed's per-campaign platform fee). An admin reviews every cycle, then the payout goes to your UPI, PayPal, or crypto wallet." },
  { q: "What counts as a verified view?", a: "Views pulled directly from the platform, filtered through viewbot detection and spot-checked by manual review. Only genuine views count toward your earnings." },
];

const TRUST_ROW = ["Free to join", "Paid per verified view", "Cancel anytime"];

export default function ClipLanding() {
  return (
    <div className="min-h-screen text-ink">
      <MarketingNav />

      <main>
        {/* Hero — real clips drifting behind the headline (same wall as home) */}
        <section className="relative isolate overflow-hidden">
        <ClipWall clips={[]} />
        <div className="relative mx-auto max-w-site px-6 py-16 text-center md:py-24">
          <Reveal immediate as="p" className="micro-label">
            For clippers
          </Reveal>
          <Reveal immediate as="h1" delay={80} className="display mx-auto mt-6 max-w-3xl text-[clamp(2.75rem,8vw,5.5rem)] leading-[0.95]">
            Get paid to clip. Per view.
          </Reveal>
          <Reveal immediate as="p" delay={160} className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-ink-soft">
            No following required. Real brand campaigns, automatic view tracking,
            monthly payouts.
          </Reveal>
          <Reveal immediate delay={240} className="mt-10">
            <Link
              href="/login"
              className="group glass-btn-primary min-h-[52px] px-9 py-4 text-base"
            >
              Start clipping{" "}
              <ArrowRight
                size={18}
                aria-hidden
                className="transition-transform duration-micro group-hover:translate-x-0.5"
              />
            </Link>
          </Reveal>
          <Reveal immediate delay={300} as="ul" className="mt-12 flex flex-wrap items-center justify-center gap-x-8 gap-y-3">
            {TRUST_ROW.map((t) => (
              <li key={t} className="flex items-center gap-2 text-sm text-ink-faint">
                <Check size={16} className="text-ink" aria-hidden /> {t}
              </li>
            ))}
          </Reveal>
        </div>
        </section>

        {/* How it works — heading pinned left, steps as glass cards right */}
        <section aria-labelledby="clip-how" className="mx-auto grid max-w-site gap-10 px-6 py-12 md:py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <Reveal as="p" className="micro-label">
              How it works
            </Reveal>
            <Reveal as="h2" delay={80} id="clip-how" className="display mt-4 text-[clamp(2rem,5vw,3.5rem)]">
              Four steps to your first payout.
            </Reveal>
            <Reveal as="p" delay={140} className="mt-4 max-w-md leading-relaxed text-ink-soft">
              From sign-up to money in your account, usually inside one monthly cycle.
            </Reveal>
            <Reveal delay={200} className="mt-8">
              <Link href="/login" className="glass-btn-primary min-h-[48px] px-7 py-3 text-sm">
                Start clipping <ArrowRight size={16} aria-hidden />
              </Link>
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
        </section>

        {/* Payout rhythm — the monthly cycle, visualized */}
        <section aria-labelledby="clip-cycle" className="mx-auto max-w-site px-6 py-12 md:py-16">
          <Reveal as="p" className="micro-label">
            The payout rhythm
          </Reveal>
          <Reveal as="h2" delay={80} id="clip-cycle" className="display mt-4 max-w-2xl text-[clamp(2rem,5vw,3.5rem)]">
            Same cycle, every month.
          </Reveal>
          <Reveal as="p" delay={140} className="mt-4 max-w-xl leading-relaxed text-ink-soft">
            No surprises, no moving goalposts. Here&apos;s exactly when money moves.
          </Reveal>
          <Reveal delay={200} className="mt-10">
            <CycleTimeline />
          </Reveal>
        </section>

        {/* Calculator */}
        <section aria-labelledby="clip-calc" className="mx-auto max-w-site px-6 py-12 md:py-16">
          <Reveal as="p" className="micro-label text-center">
            Do the math
          </Reveal>
          <Reveal as="h2" delay={80} id="clip-calc" className="display mx-auto mt-4 max-w-2xl text-center text-[clamp(2rem,5vw,3.5rem)]">
            What could your clips earn?
          </Reveal>
          <Reveal as="p" delay={140} className="mx-auto mt-4 max-w-xl text-center leading-relaxed text-ink-soft">
            Move the sliders to see what your posting habit could be worth at a
            campaign&apos;s rate.
          </Reveal>
          <Reveal delay={200} className="mt-10">
            <EarningsCalculator />
          </Reveal>
        </section>

        {/* Why — glass bento: two wide cards, then three */}
        <section aria-labelledby="clip-why" className="mx-auto max-w-site px-6 py-12 md:py-16">
          <Reveal as="p" className="micro-label">
            Why Wondeed
          </Reveal>
          <Reveal as="h2" delay={80} id="clip-why" className="display mt-4 max-w-2xl text-[clamp(2rem,5vw,3.5rem)]">
            Built for people who already clip.
          </Reveal>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
            {WHY.map((w, i) => (
              <Reveal
                key={w.title}
                delay={i * 60}
                className={`rounded-card border border-line/10 bg-surface p-6 md:p-7 ${
                  i < 2 ? "lg:col-span-3" : "lg:col-span-2"
                } ${i === WHY.length - 1 ? "sm:col-span-2 lg:col-span-2" : ""}`}
              >
                <span aria-hidden className="glass flex h-11 w-11 items-center justify-center rounded-full text-ink">
                  <w.icon size={20} />
                </span>
                <h3 className="display mt-5 text-xl">{w.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{w.body}</p>
              </Reveal>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section aria-labelledby="clip-faq" className="mx-auto max-w-3xl px-6 py-12 md:py-16">
          <Reveal as="h2" id="clip-faq" className="display text-center text-[clamp(2rem,5vw,3.5rem)]">
            Questions, answered
          </Reveal>
          <Reveal delay={100} className="mt-10">
            <Faq items={FAQ_ITEMS} />
          </Reveal>
        </section>

        {/* Final CTA — black */}
        <section className="bg-black py-20 text-center text-white md:py-28">
          <div className="mx-auto max-w-site px-6">
            <Reveal as="h2" className="display mx-auto max-w-3xl text-[clamp(2.5rem,7vw,5rem)] leading-[1.0] text-white">
              Your next clip could pay for itself.
            </Reveal>
            <Reveal delay={120} className="mt-10">
              <Link
                href="/login"
                className="group glass-btn-primary glass-light min-h-[52px] px-9 py-4 text-base"
              >
                Start clipping{" "}
                <ArrowRight
                  size={18}
                  aria-hidden
                  className="transition-transform duration-micro group-hover:translate-x-0.5"
                />
              </Link>
            </Reveal>
          </div>
        </section>
      </main>

      <MarketingFooter />
    </div>
  );
}
