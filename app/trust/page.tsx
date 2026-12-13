import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Eye, ShieldCheck, UserCheck, Wallet, Zap } from "lucide-react";
import MarketingNav from "@/components/MarketingNav";
import { MarketingFooter } from "@/components/marketing";
import { Card } from "@/components/ui";
import { Reveal } from "@/components/motion";

export const metadata: Metadata = {
  title: "Wondeed Trust & Safety: How Views and Payouts Work",
  description:
    "How Wondeed keeps views honest and money safe: views read from the platform, admin clip review, and reviewed payouts.",
  alternates: { canonical: "/trust" },
};

/**
 * All claims below reflect real platform behavior:
 * - Optional bio-code verification; YouTube live via YouTube Data API; IG/TikTok via Apify bio scrape; X not supported — lib/actions.ts
 * - Clips held in pending_review until admin approves — lib/actions.ts (uploadClips)
 * - View sources: YouTube Data API (lib/youtube.ts), Instagram/TikTok via Apify (lib/apify.ts)
 * - Flagging is manual (admins) — lib/admin-actions.ts. There is no automatic spike or bot detection.
 * - Payout requests, $10 minimum — lib/payout-actions.ts, lib/payout-math.ts
 */

const PILLARS = [
  {
    icon: UserCheck,
    title: "Every page is checked",
    body: "We read which page each clip was posted from, and an admin checks it before the clip can earn. Clippers can also prove they own a page with a unique code in its bio, checked by our bot. Once a page is verified, no one else can submit its posts.",
  },
  {
    icon: Eye,
    title: "Views read from the platform",
    body: "YouTube views come from the YouTube Data API. Instagram and TikTok views are read from the public post. Nobody self-reports numbers, and nobody types view counts into a form — the platform reads them directly.",
  },
  {
    icon: ShieldCheck,
    title: "Every clip passes human review",
    body: "Before a single view counts, an admin checks the clip, the page it was posted from and the campaign brief. Uploads stay in review until approved.",
  },
  {
    icon: Zap,
    title: "Suspicious clips get paused",
    body: "We record view counts over time. If a clip's views look wrong, an admin can flag it, which pauses its earnings while we review it.",
  },
  {
    icon: Wallet,
    title: "Paid when you ask",
    body: "Clippers can request a payout once their balance reaches $10. Every request is reviewed before money is sent, within 24 hours. Smaller balances stay until they reach the minimum.",
  },
];

export default function TrustPage() {
  return (
    <div className="min-h-screen text-ink">
      <MarketingNav
        ctaHref="/brand/request"
        ctaLabel="Start a campaign"
        signInHref="/login"
        signInLabel="Sign in"
      />

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-site px-6 py-12 text-center md:py-20">
          <Reveal immediate as="p" className="micro-label">
            Trust &amp; Safety
          </Reveal>
          <Reveal immediate as="h1" className="display mt-4 text-4xl md:text-6xl">
            Honest views.
            <br />
            Honest money.
          </Reveal>
          <Reveal immediate as="p" className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-ink-soft md:text-lg">
            A pay-per-view marketplace only works if the views are real. Here&apos;s
            exactly what stands between fake engagement and your money.
          </Reveal>
        </section>

        {/* Pillars */}
        <section className="mx-auto max-w-site px-6 pb-12 md:pb-20">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {PILLARS.map((p, i) => (
              <Reveal key={p.title} delay={Math.min(i * 0.06, 0.24)} className="h-full">
                <Card className="h-full p-6 md:p-7">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full border border-ink/15">
                    <p.icon size={20} strokeWidth={1.8} />
                  </span>
                  <h2 className="mt-5 text-lg font-bold">{p.title}</h2>
                  <p className="mt-3 text-sm leading-relaxed text-ink-soft">{p.body}</p>
                </Card>
              </Reveal>
            ))}

            {/* CTA card fills the 6th slot */}
            <Reveal delay={0.24} className="h-full">
              <Card className="flex h-full flex-col justify-between bg-ink p-6 text-paper md:p-7">
                <div>
                  <h2 className="text-lg font-bold">See it in the open</h2>
                  <p className="mt-3 text-sm leading-relaxed text-paper/70">
                    Our pricing, FAQ, and policies are all public. If something
                    looks off, the Grievance Officer page tells you exactly how
                    to raise it.
                  </p>
                </div>
                <div className="mt-6 flex flex-wrap gap-3">
                  <Link
                    href="/pricing"
                    className="glass-btn-primary glass-light inline-flex min-h-[44px] items-center gap-2 px-5 text-sm"
                  >
                    Pricing <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                  <Link
                    href="/faq"
                    className="pill inline-flex min-h-[44px] items-center border border-paper/25 px-5 text-sm font-semibold text-paper"
                  >
                    FAQ
                  </Link>
                </div>
              </Card>
            </Reveal>
          </div>
        </section>

        {/* Enforcement note */}
        <section className="border-t border-ink/10">
          <div className="mx-auto max-w-3xl px-6 py-12 md:py-16">
            <Reveal as="h2" className="display text-2xl md:text-3xl">
              What happens when someone cheats
            </Reveal>
            <Reveal as="p" className="mt-4 text-sm leading-relaxed text-ink-soft md:text-base">
              Viewbots, engagement pods, bought views — flagged clips go to manual
              review, and confirmed fraud means suspension: no uploads, no earnings.
              If you believe a flag was wrong, you can appeal through our{" "}
              <Link href="/policies/grievance-officer" className="font-semibold text-ink underline underline-offset-4">
                Grievance Officer
              </Link>
              , with a decision back within 30 days.
            </Reveal>
          </div>
        </section>
      </main>

      <MarketingFooter />
    </div>
  );
}
