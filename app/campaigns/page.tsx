import type { Metadata } from "next";
import MarketingNav from "@/components/MarketingNav";
import { MarketingFooter } from "@/components/marketing";
import { Reveal } from "@/components/motion";
import CampaignGrid from "@/components/CampaignGrid";
import { DiscordCta } from "@/components/DiscordCta";
import { DISCORD_INVITE_URL } from "@/lib/discord-invite";
import { getFundedBrandIds, getPublicCampaigns } from "@/lib/db";
import { isEnded } from "@/components/campaign-meta";
import { rankCampaigns } from "@/lib/public-campaigns";

const SEO_TITLE = "Live Clipping Campaigns — Earn Per View | Wondeed";
const SEO_DESCRIPTION =
  "Brand campaigns paying clippers per verified view right now. See the rate, platforms and requirements, then join through our Discord.";

export const metadata: Metadata = {
  title: SEO_TITLE,
  description: SEO_DESCRIPTION,
  alternates: { canonical: "/campaigns" },
  openGraph: { title: SEO_TITLE, description: SEO_DESCRIPTION, url: "/campaigns" },
  twitter: { card: "summary_large_image", title: SEO_TITLE, description: SEO_DESCRIPTION },
};

// Read at build time and refreshed every 5 minutes (ISR).
export const revalidate = 300;

export default async function CampaignsPage() {
  const all = await getPublicCampaigns();
  const funded = await getFundedBrandIds(all.map((c) => c.brandId).filter((b): b is string => Boolean(b)));
  const fundedIds = [...funded];
  // Paused-but-not-ended campaigns are in neither list: not joinable, not finished.
  const live = rankCampaigns(all.filter((c) => !isEnded(c) && c.status !== "paused"), funded);
  const past = all.filter(isEnded);

  return (
    <div className="min-h-screen text-ink">
      <MarketingNav />

      <main className="mx-auto max-w-site px-6">
        <section aria-labelledby="campaigns-live" className="py-12 md:py-16">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <Reveal immediate as="p" className="micro-label">
                {live.length > 0 ? `${live.length} live now` : "Live now"}
              </Reveal>
              <Reveal immediate as="h1" delay={80} id="campaigns-live" className="display mt-4 max-w-3xl text-[clamp(2.5rem,6vw,4.5rem)] leading-[1.05]">
                Campaigns paying right now.
              </Reveal>
              <Reveal immediate as="p" delay={140} className="mt-4 max-w-xl leading-relaxed text-ink-soft">
                Open a campaign to see the rate and requirements, then hit Join now. It takes you to our
                Discord, where you get the brief and post your first clip.
              </Reveal>
            </div>
            <Reveal immediate delay={200} className="shrink-0">
              <DiscordCta className="glass-btn min-h-[48px] px-6 py-3 text-sm" />
            </Reveal>
          </div>

          <div className="mt-10">
            {live.length > 0 ? (
              <CampaignGrid campaigns={live} fundedBrandIds={fundedIds} joinHref={DISCORD_INVITE_URL} />
            ) : (
              <p className="rounded-card border border-line/10 px-6 py-10 text-center text-ink-soft">
                No live campaigns this minute. New ones drop in our Discord first.
              </p>
            )}
          </div>
        </section>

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
              <CampaignGrid campaigns={past} fundedBrandIds={fundedIds} joinHref={DISCORD_INVITE_URL} />
            </div>
          </section>
        )}
      </main>

      <MarketingFooter />
    </div>
  );
}
