import type { Metadata } from "next";
import Link from "next/link";
import MarketingNav from "@/components/MarketingNav";
import { MarketingFooter } from "@/components/marketing";
import CampaignGrid from "@/components/CampaignGrid";
import { GuideLinks } from "@/components/GuideLinks";
import { JsonLd, breadcrumbSchema } from "@/components/JsonLd";
import { DISCORD_INVITE_URL } from "@/lib/discord-invite";
import { getFundedBrandIds, getPublicCampaigns } from "@/lib/db";
import { isJoinable, rankCampaigns, withoutMoney } from "@/lib/public-campaigns";

const PATH = "/clipping-jobs-india";
const TITLE = "Clipping Jobs in India: Paid per View by UPI | Wondeed";
const DESCRIPTION =
  "Earn from home by clipping videos for Instagram Reels and YouTube Shorts. Paid per verified view, no platform fee, UPI payout from $10.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { title: TITLE, description: DESCRIPTION, url: PATH, images: ["/opengraph-image"] },
};

// Same refresh as /campaigns: the live list is real data.
export const revalidate = 300;

const STEPS = [
  { title: "Sign up free", body: "Sign in with Google. There is no follower minimum to join Wondeed." },
  { title: "Pick a campaign", body: "Read the rules here. Sign in to see the rate per 100K views before you join." },
  { title: "Post on Reels or Shorts", body: "Cut clips from the brand's content and post them from your own accounts." },
  { title: "Submit the link", body: "Paste each post's link. Verified views count toward your earnings." },
  { title: "Get paid by UPI", body: "Once you have $10, request a payout. It is sent within 24 hours after review." },
];

/**
 * India landing page for clippers. Copy rule: only facts the product backs
 * (public/pricing.md is the source); site-facts.test.ts scans this file.
 */
export default async function ClippingJobsIndiaPage() {
  const all = await getPublicCampaigns();
  const funded = await getFundedBrandIds(all.map((c) => c.brandId).filter((b): b is string => Boolean(b)));
  const live = rankCampaigns(all.filter(isJoinable), funded).map(withoutMoney);

  return (
    <div className="min-h-screen text-ink">
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Clipping jobs in India", path: PATH },
        ])}
      />
      <MarketingNav />

      <main className="mx-auto max-w-site px-6 py-14 md:py-20">
        <p className="micro-label">For clippers in India</p>
        <h1 className="display mt-3 max-w-3xl text-[clamp(2.5rem,7vw,4.5rem)] leading-[0.95]">
          Clipping jobs in India, paid per view by UPI.
        </h1>
        <p className="mt-5 max-w-2xl text-lg leading-relaxed text-ink-soft">
          Clipping means cutting short clips from a brand&apos;s or creator&apos;s videos and posting them on Instagram
          Reels and YouTube Shorts. On Wondeed you earn the campaign&apos;s full rate for every verified view, with no
          platform fee, and you can withdraw to your UPI ID from $10.
        </p>

        <section aria-labelledby="india-steps" className="mt-14">
          <h2 id="india-steps" className="display text-3xl md:text-4xl">How it works</h2>
          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {STEPS.map((s, i) => (
              <li key={s.title} className="rounded-card border border-line/10 p-5">
                <span className="micro-label">Step {i + 1}</span>
                <h3 className="mt-2 font-semibold text-ink">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="india-live" className="mt-16">
          <h2 id="india-live" className="display text-3xl md:text-4xl">
            {live.length > 0 ? `${live.length} campaigns live now` : "Live campaigns"}
          </h2>
          <div className="mt-8">
            {live.length > 0 ? (
              <CampaignGrid campaigns={live} fundedBrandIds={[...funded]} joinHref={DISCORD_INVITE_URL} columns="sm:grid-cols-2 lg:grid-cols-3" />
            ) : (
              <p className="rounded-card border border-line/10 px-6 py-10 text-center text-ink-soft">
                No live campaigns this minute. New ones are announced in our Discord first.
              </p>
            )}
          </div>
        </section>

        <section aria-labelledby="india-facts" className="mt-16 grid gap-10 lg:grid-cols-2">
          <div>
            <h2 id="india-facts" className="display text-3xl">The facts that matter in India</h2>
            <ul className="mt-5 list-disc space-y-2 pl-5 leading-relaxed text-ink-soft">
              <li>Post on Instagram Reels and YouTube Shorts. TikTok also counts on Wondeed, but it isn&apos;t available in India.</li>
              <li>Balances are in US dollars. Request a payout to your UPI ID once you have $10; smaller balances carry forward.</li>
              <li>Payouts are on request, sent within 24 hours after review. There is no monthly cycle.</li>
              <li>Wondeed takes no cut: you earn the full per-view rate the brand sets.</li>
              <li>X (Twitter) clips can&apos;t earn yet.</li>
            </ul>
            <p className="mt-6">
              <Link href="/tools/clipping-earnings-calculator" className="font-semibold text-ink underline underline-offset-2">
                Work out what you could earn
              </Link>
            </p>
          </div>

          <div lang="hi-Latn">
            <h2 className="display text-3xl">Clipping se paise kaise kamaye?</h2>
            <p className="mt-5 leading-relaxed text-ink-soft">
              Kisi brand ya creator ke video se chhote clips banao aur apne Instagram Reels ya YouTube Shorts account par
              post karo. Har verified view par campaign ka poora rate milta hai, Wondeed koi fee nahi leta. $10 hote hi
              UPI par payout maang sakte ho, aur review ke baad 24 ghante ke andar paisa bhej diya jaata hai. Followers ki
              koi minimum zaroorat nahi hai.
            </p>
            <p className="mt-4">
              <Link href="/login" className="font-semibold text-ink underline underline-offset-2">
                Free mein shuru karo
              </Link>
            </p>
          </div>
        </section>
      </main>

      <GuideLinks
        title="Guides for new clippers"
        slugs={[
          "clipping-se-paise-kaise-kamaye",
          "clipping-platforms-india-upi",
          "is-clipping-real-or-fake",
          "get-paid-for-clipping-upi-paypal-crypto",
          "instagram-reels-clipping-guide",
          "youtube-shorts-clipping-guide",
        ]}
      />

      <MarketingFooter />
    </div>
  );
}
