import type { Metadata } from "next";
import MarketingNav from "@/components/MarketingNav";
import { MarketingFooter } from "@/components/marketing";
import { Reveal } from "@/components/motion";
import CampaignGrid from "@/components/CampaignGrid";
import { JsonLd, SITE_URL } from "@/components/JsonLd";
import { discordGo } from "@/lib/discord-invite";
import { getFundedBrandIds, getPublicCampaigns } from "@/lib/db";
import { isEnded } from "@/components/campaign-meta";
import { isJoinable, rankCampaigns, withoutMoney } from "@/lib/public-campaigns";
import type { Campaign } from "@/lib/types";
import { SignupBrief } from "./signup-brief";

const SEO_TITLE = "Live Clipping Campaigns — Earn Per View | Wondeed";
const SEO_DESCRIPTION =
  "Brand campaigns paying clippers per verified view right now. See the platforms and requirements, then sign up to see the rate and join.";

export const metadata: Metadata = {
  title: SEO_TITLE,
  description: SEO_DESCRIPTION,
  alternates: { canonical: "/campaigns" },
  // These replace the root layout's objects wholesale, so siteName/type/images are restated.
  openGraph: {
    title: SEO_TITLE,
    description: SEO_DESCRIPTION,
    url: "/campaigns",
    siteName: "Wondeed",
    type: "website",
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "Wondeed — Clip. Post. Get Paid." }],
  },
  twitter: { card: "summary_large_image", title: SEO_TITLE, description: SEO_DESCRIPTION, images: ["/opengraph-image"] },
};

// Read at build time and refreshed every 5 minutes (ISR).
export const revalidate = 300;

/** CollectionPage + breadcrumb, listing the live campaigns (each deep-links its overlay). */
function campaignsSchema(live: Campaign[]) {
  const url = `${SITE_URL}/campaigns`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": url,
        url,
        name: SEO_TITLE,
        description: SEO_DESCRIPTION,
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: live.length,
          itemListElement: live.map((c, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: c.name,
            url: `${url}?campaign=${encodeURIComponent(c.slug)}`,
          })),
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
          { "@type": "ListItem", position: 2, name: "Campaigns", item: url },
        ],
      },
    ],
  };
}

export default async function CampaignsPage() {
  const all = await getPublicCampaigns();
  const funded = await getFundedBrandIds(all.map((c) => c.brandId).filter((b): b is string => Boolean(b)));
  const fundedIds = [...funded];
  // Same "live" as the homepage pill. Private (invite-only) and paused campaigns
  // aren't listed: a visitor can't join them and they aren't finished either.
  const live = rankCampaigns(all.filter(isJoinable), funded).map(withoutMoney);
  const past = all.filter(isEnded).map(withoutMoney);

  return (
    <div className="min-h-screen text-ink">
      <JsonLd data={campaignsSchema(live)} />
      <MarketingNav />

      <main className="mx-auto max-w-site px-6">
        {/* The cards are the page: on a laptop the whole first card must
            show without scrolling. From lg the intro sits
            beside the grid instead of above it, and stays pinned while a long
            list scrolls; below lg it is kept short. */}
        <section
          aria-labelledby="campaigns-live"
          className="grid gap-6 py-8 md:py-12 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:gap-12"
        >
          <div className="lg:sticky lg:top-28 lg:self-start">
            <Reveal immediate as="p" className="micro-label">
              {live.length > 0 ? `${live.length} live now` : "Live now"}
            </Reveal>
            <Reveal immediate as="h1" delay={80} id="campaigns-live" className="display mt-3 text-[clamp(2.25rem,5vw,3.25rem)] leading-[1.05]">
              Clipping campaigns paying right now.
            </Reveal>
            <Reveal immediate as="p" delay={140} className="mt-3 leading-relaxed text-ink-soft">
              Brands pay per verified view on TikTok, Reels and Shorts. Open a campaign to see its
              rules, then sign up to see the rate and join.
            </Reveal>
          </div>

          <div>
            <h2 className="sr-only">Live campaigns</h2>
            {live.length > 0 ? (
              <CampaignGrid
                campaigns={live}
                fundedBrandIds={fundedIds}
                joinHref={discordGo("campaigns")}
                columns="sm:grid-cols-2 2xl:grid-cols-3"
              />
            ) : (
              <p className="rounded-card border border-line/10 px-6 py-10 text-center text-ink-soft">
                No live campaigns this minute. New ones drop in our Discord first.
              </p>
            )}
          </div>
        </section>

        <SignupBrief />

        {past.length > 0 && (
          <section aria-labelledby="campaigns-past" className="border-t border-line/10 py-12 md:py-16">
            <div className="flex items-baseline justify-between gap-4">
              <h2 id="campaigns-past" className="display text-[clamp(1.75rem,4vw,2.75rem)]">
                Past campaigns
              </h2>
              <span className="micro-label">{past.length} closed</span>
            </div>
            <p className="mt-2 text-ink-soft">Campaigns that have finished. New ones drop in our Discord first.</p>
            <div className="mt-8">
              <CampaignGrid campaigns={past} fundedBrandIds={fundedIds} joinHref={discordGo("campaigns-past")} />
            </div>
          </section>
        )}
      </main>

      <MarketingFooter />
    </div>
  );
}
