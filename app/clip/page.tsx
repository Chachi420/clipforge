import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import MarketingNav from "@/components/MarketingNav";
import { Faq, MarketingFooter } from "@/components/marketing";
import { GuideLinks } from "@/components/GuideLinks";
import { Reveal } from "@/components/motion";
import { PayoutTimeline } from "@/components/infographics";
import { ClipWall } from "@/components/showcase";
import { DiscordCta } from "@/components/DiscordCta";
import { ExplainerVideo } from "./explainer-video";
import { StartWhereYouAre, TwoWaysToEarn } from "./earn-ways";
import { PinnedSection } from "./pinned-section";
import { LiveCampaignsPill } from "./live-campaigns";
import { getPublicCampaigns } from "@/lib/db";
import { isJoinable } from "@/lib/public-campaigns";

// The live-campaign count is read at build time and refreshed every 5 minutes (ISR).
export const revalidate = 300;

const SEO_TITLE = "Get Paid to Clip — Earn Per View | Wondeed";
const SEO_DESCRIPTION =
  "Get paid per verified view. Clip brand campaigns or run banners on TikTok, Reels and Shorts. Free to join, no following needed. Paid via UPI, PayPal or crypto.";

export const metadata: Metadata = {
  title: SEO_TITLE,
  description: SEO_DESCRIPTION,
  // Same page as `/`, so search engines credit the home page.
  alternates: { canonical: "/" },
  // Without these, /clip inherits the home page's share card from the root layout.
  openGraph: { title: SEO_TITLE, description: SEO_DESCRIPTION, url: "/", images: ["/opengraph-image"] },
  twitter: { card: "summary_large_image", title: SEO_TITLE, description: SEO_DESCRIPTION, images: ["/opengraph-image"] },
};

// YouTube video ID of the explainer (the part after `v=` in the URL).
const EXPLAINER_VIDEO_ID = "Xf65uWHueGA";

const STEPS = [
  {
    n: "01",
    title: "Pick a campaign",
    body: "Sign up with Google and browse live briefs from real brands. The rate per 100K views, accepted platforms, and any bounties are shown before you join, so you know what a post is worth before you edit.",
  },
  {
    n: "02",
    title: "Connect your accounts",
    body: "Connect your Discord right after you sign up. One tap adds you to the Wondeed server, which you need before you post and where new campaigns drop first. Then post from your own TikTok, Instagram, or YouTube accounts.",
  },
  {
    n: "03",
    title: "Add your payout method",
    body: "UPI, PayPal, or crypto (USDC / USDT). Add it once and every payout goes there.",
  },
  {
    n: "04",
    title: "Post your content",
    body: "Cut clips from campaign content, or run the brand's banner on your own videos. Paste your links in and views are pulled from the platforms automatically.",
  },
];

const FAQ_ITEMS = [
  { q: "Is joining free?", a: "Yes. No sign-up fee, no subscription, and Wondeed takes no cut: you keep the full published rate." },
  { q: "How much can I earn?", a: "Each campaign sets its own rate per 100K verified views, and you see it before you join. At an example rate of $40 per 100K, a clip with 100K verified views earns $40." },
  { q: "When do I get paid?", a: "Whenever you like, once you have at least $10. Request a payout from your dashboard, our team reviews it, and the money goes to your UPI, PayPal, or crypto wallet within 24 hours." },
  { q: "What counts as a verified view?", a: "Views read directly from the platform, on a clip our team has approved. Every payout request is reviewed before money is sent, and fake views don't earn." },
  { q: "Can I do both banner promotion and content clipping?", a: "Yes. If a campaign offers both formats, you can run both on the same page or on different pages." },
  { q: "Do I need to join the Discord?", a: "Yes. After you sign up with Google, connect your Discord and we add you to the Wondeed server. You need both before you can post clips. It's also where new campaigns are announced and where you can ask the team and other clippers for help." },
  { q: "Do I need to mark banner posts as ads?", a: "Yes. Banner promotions are paid brand placements, so use your platform's paid partnership or ad label. It keeps your page safe and the brand happy." },
];

const TRUST_ROW = ["Free to join", "No following needed", "UPI, PayPal or crypto"];

export default async function ClipLanding() {
  const liveCount = (await getPublicCampaigns()).filter(isJoinable).length;
  return (
    <div className="min-h-screen text-ink">
      <MarketingNav ctaLabel="Start clipping & earn" />

      <main>
        {/* Hero — real clips drifting behind the headline (same wall as home) */}
        <section className="relative isolate overflow-hidden">
        <ClipWall clips={[]} />
        <div className="relative mx-auto max-w-site px-6 py-16 text-center md:py-24">
          <Reveal immediate className="mb-6">
            <LiveCampaignsPill count={liveCount} />
          </Reveal>
          <Reveal immediate as="p" className="micro-label">
            For clippers
          </Reveal>
          <Reveal immediate as="h1" delay={80} className="display mx-auto mt-6 max-w-3xl text-[clamp(2.75rem,8vw,5.5rem)] leading-[1.12]">
            Get paid to clip. Per view.
          </Reveal>
          <Reveal immediate as="p" delay={160} className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-ink-soft">
            Clip brand campaigns or run a brand&apos;s banner on your own videos, and earn on
            every verified view.
          </Reveal>
          <Reveal immediate delay={240} className="mt-10 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
            <Link
              href="/login"
              className="group glass-btn-primary min-h-[52px] px-9 py-4 text-base"
            >
              Start clipping & earn{" "}
              <ArrowRight
                size={18}
                aria-hidden
                className="transition-transform duration-micro group-hover:translate-x-0.5"
              />
            </Link>
            <DiscordCta />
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

        {/* Explainer video — straight after the promise, while attention is highest */}
        <section aria-labelledby="clip-video" className="mx-auto max-w-5xl px-6 py-12 text-center md:py-16">
            <Reveal as="p" className="micro-label">
              Watch first
            </Reveal>
            <Reveal as="h2" delay={80} id="clip-video" className="display mx-auto mt-4 max-w-2xl text-[clamp(2rem,5vw,3.5rem)]">
              From first clip to first payout.
            </Reveal>
            <Reveal as="p" delay={140} className="mx-auto mt-4 max-w-xl leading-relaxed text-ink-soft">
              A short walkthrough of picking a campaign, posting on your page and getting paid.
            </Reveal>
            <Reveal delay={200} className="mt-10">
              <ExplainerVideo videoId={EXPLAINER_VIDEO_ID} title="How Wondeed works for clippers" />
            </Reveal>
          </section>

        <TwoWaysToEarn />
        <StartWhereYouAre />

        {/* How it works — heading pins while the steps scroll past */}
        <PinnedSection
          headingId="clip-how"
          kicker="How it works"
          title="Four steps to your first payout."
          intro="From sign-up to money in your account, with payouts whenever you ask for them."
          aside={
            <Link href="/login" className="glass-btn-primary min-h-[48px] px-7 py-3 text-sm">
              Start clipping & earn <ArrowRight size={16} aria-hidden />
            </Link>
          }
        >
            <ol>
              {STEPS.map((s, i) => (
                <Reveal
                  key={s.n}
                  as="li"
                  delay={i * 80}
                  className={`border-t border-line/10 py-6 md:py-10 ${i === STEPS.length - 1 ? "border-b" : ""}`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-baseline sm:gap-8">
                    <span className="display text-5xl text-ink-faint" aria-hidden>
                      {s.n}
                    </span>
                    <div className="max-w-xl">
                      <h3 className="display text-2xl">{s.title}</h3>
                      <p className="mt-3 leading-relaxed text-ink-soft">{s.body}</p>
                    </div>
                  </div>
                </Reveal>
              ))}
            </ol>
        </PinnedSection>

        {/* How a payout works */}
        <section aria-labelledby="clip-cycle" className="mx-auto max-w-site px-6 py-12 md:py-16">
          <Reveal as="p" className="micro-label">
            How payouts work
          </Reveal>
          <Reveal as="h2" delay={80} id="clip-cycle" className="display mt-4 max-w-2xl text-[clamp(2rem,5vw,3.5rem)]">
            Paid when you ask.
          </Reveal>
          <Reveal as="p" delay={140} className="mt-4 max-w-xl leading-relaxed text-ink-soft">
            Your verified views add up as they land. Request a payout once you have $10, we review
            it, and the money is sent within 24 hours.
          </Reveal>
          <Reveal delay={200} className="mt-10">
            <PayoutTimeline />
          </Reveal>
        </section>

        {/* FAQ */}
        <PinnedSection
          headingId="clip-faq"
          kicker="FAQ"
          title="Questions, answered."
          intro="Everything a new clipper asks before their first post."
        >
          <Faq items={FAQ_ITEMS} />
        </PinnedSection>

        <GuideLinks
          title="Clipping guides"
          slugs={["how-to-become-a-clipper", "how-much-do-clippers-make", "get-paid-for-clipping-upi-paypal-crypto", "is-wondeed-legit"]}
        />

        {/* Final CTA — black */}
        <section className="bg-black py-20 text-center text-white md:py-28">
          <div className="mx-auto max-w-site px-6">
            <Reveal as="h2" className="display mx-auto max-w-3xl text-[clamp(2.5rem,7vw,5rem)] leading-[1.0] text-white">
              Your next clip could be your first payout.
            </Reveal>
            <Reveal as="p" delay={60} className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-white/70">
              Free to join. Paid on views. Start today with the page you have, or the one you make tonight.
            </Reveal>
            <Reveal delay={120} className="mt-10 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
              <Link
                href="/login"
                className="group glass-btn-primary glass-light min-h-[52px] px-9 py-4 text-base"
              >
                Start clipping & earn{" "}
                <ArrowRight
                  size={18}
                  aria-hidden
                  className="transition-transform duration-micro group-hover:translate-x-0.5"
                />
              </Link>
              <DiscordCta className="glass-btn on-dark min-h-[52px] px-7 py-4 text-base text-white" />
            </Reveal>
          </div>
        </section>
      </main>

      <MarketingFooter />
    </div>
  );
}
