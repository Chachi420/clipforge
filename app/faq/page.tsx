import type { Metadata } from "next";
import MarketingNav from "@/components/MarketingNav";
import { MarketingFooter } from "@/components/marketing";
import { GuideLinks } from "@/components/GuideLinks";
import { Reveal } from "@/components/motion";
import { JsonLd, faqPageSchema } from "@/components/JsonLd";
import { FaqGroup } from "./FaqGroup";

export const metadata: Metadata = {
  title: "Wondeed FAQ: Payouts, Views and Fees",
  description:
    "Straight answers about how Wondeed works — for clippers and brands. Verification, payouts, pricing, and view tracking.",
  alternates: { canonical: "/faq" },
};

/**
 * Every answer below is grounded in real platform behavior:
 * - Bio-code verification — lib/actions.ts (connectSocialAccount / verifySocialAccount)
 * - Clips held in pending_review until admin approves — lib/actions.ts (uploadClips)
 * - Payout requests, $10 minimum — lib/payout-actions.ts, lib/payout-math.ts
 * - Brand prepay + budget caps — lib/brand-actions.ts
 * - View sources: YouTube Data API, Instagram via Apify — lib/youtube.ts, lib/apify.ts
 */

const CLIPPER_FAQ: { q: string; a: string }[] = [
  {
    q: "How do I get my account verified?",
    a: "Verifying is optional: you can submit clips without it, and the page is added to your Accounts once we approve a clip from it. Verify to join campaigns with a follower minimum or earn bonus rates. Connect your account from your dashboard and you'll get a unique verification code. Put that code in the account's bio. Our bot checks the bio automatically on YouTube, Instagram and TikTok. X isn't available yet.",
  },
  {
    q: "What happens after I submit a clip?",
    a: "Our team reviews every clip within 24 hours, checking the page it's from and that it fits the campaign. Until then it shows as In review. Only approved clips get tracked for views.",
  },
  {
    q: "How are my views counted?",
    a: "YouTube views come straight from the YouTube Data API. Instagram and TikTok views are read from the public post. We take a snapshot the moment you upload, then refresh all clips once daily, so only genuine accumulated views count toward your earnings.",
  },
  {
    q: "When do I get paid?",
    a: "Whenever you like, once you have at least $10. Press Request payout on your dashboard; our team reviews it and sends the money to your saved payout method within 24 hours. Anything under $10 stays on your balance until you reach it.",
  },
  {
    q: "Can a campaign reject my views?",
    a: "Campaigns can set minimum view thresholds per post and per clipper. Clips below the per-post minimum don't count toward earnings at all — that's the brand's quality filter, and it's visible before you submit, so there are no surprises.",
  },
  {
    q: "What gets me suspended?",
    a: "Fake engagement — viewbots, engagement pods, bought views. Our team reviews every clip and every payout request, and pauses clips with suspicious views. Suspended accounts can't upload or earn. If you think a flag was wrong, you can appeal through the Grievance Officer page.",
  },
];

const BRAND_FAQ: { q: string; a: string }[] = [
  {
    q: "How do campaigns get priced?",
    a: "You set a budget cap and a per-view rate for your campaign. Clippers earn your full rate for every verified view: Wondeed takes no cut. There are no setup fees, subscriptions, or seat charges — money only moves when views happen.",
  },
  {
    q: "Do I pay before the campaign runs?",
    a: "Yes — brands top up their balance before a campaign goes live. It's prepay only. Your budget cap is the most clippers can be paid in total. Spend is checked daily and after each payout request, and the campaign pauses at the first check after it reaches the cap, so clippers stop earning against it.",
  },
  {
    q: "How do I know the views are real?",
    a: "Three layers. First, we read the page each clip was posted from, and refuse posts from a page another clipper has verified. Second, views are read from the platform — the YouTube Data API for YouTube, the public post for Instagram and TikTok — not self-reported. Third, our team approves every clip before its views count, can pause a suspicious one, and reviews every payout request before money is sent.",
  },
  {
    q: "Who approves the clips?",
    a: "Every clip passes admin review before it's tracked. That means a human checks the clip, the page it was posted from and that it fits your campaign before a single view counts toward your budget. You can also set minimum view thresholds per post so low-effort clips never earn.",
  },
  {
    q: "What budget ranges do you work with?",
    a: "When you request brand access you pick a rough range: under $1K, $1K–$5K, $5K–$25K, or $25K and up. That helps us match you with the right clippers and campaign setup. Your per-campaign budget cap is what actually controls spend.",
  },
  {
    q: "Can I pause or stop a campaign?",
    a: "Yes. Campaigns pause automatically once spend reaches the budget cap, and you can pause manually any time from your dashboard. Remaining budget stays in your balance for future campaigns.",
  },
  {
    q: "What do I get in the dashboard?",
    a: "A live view of verified views per clip, spend against your budget cap, and which clippers are driving reach. Every payout is recorded against its campaign, so you always know what it cost and what it bought.",
  },
];

export default function FaqPage() {
  return (
    <div className="min-h-screen text-ink">
      <JsonLd data={faqPageSchema([...CLIPPER_FAQ, ...BRAND_FAQ])} />
      <MarketingNav
        ctaHref="/brand/request"
        ctaLabel="Start a campaign"
      />

      <main className="mx-auto max-w-3xl px-6 py-12 md:py-20">
        <Reveal immediate as="p" className="micro-label">
          FAQ
        </Reveal>
        <Reveal immediate as="h1" className="display mt-4 text-4xl md:text-5xl">
          Questions, answered straight.
        </Reveal>
        <Reveal immediate as="p" className="mt-4 text-sm leading-relaxed text-ink-soft md:text-base">
          No marketing gloss — just how the platform actually works.
        </Reveal>

        <div className="mt-12 space-y-16 md:mt-16">
          <Reveal>
            <FaqGroup title="For clippers" items={CLIPPER_FAQ} />
          </Reveal>
          <Reveal>
            <FaqGroup title="For brands" items={BRAND_FAQ} />
          </Reveal>
        </div>
      </main>

      <GuideLinks
        title="Read more"
        slugs={["is-wondeed-legit", "get-paid-for-clipping-upi-paypal-crypto", "wondeed-vs-content-rewards-vs-vyro", "what-a-clipping-campaign-costs"]}
      />

      <MarketingFooter />
    </div>
  );
}
