import { Reveal } from "@/components/motion";
import { PinnedSection } from "./pinned-section";

const WAYS = [
  {
    n: "01",
    title: "Banner promotion",
    body: "Add the brand's banner or logo to your videos, the way the campaign rules describe. Keep posting the content your audience already loves while the brand rides along.",
    tag: "Best for pages with their own style and a loyal audience",
    art: "banner",
  },
  {
    n: "02",
    title: "Content clipping",
    body: "Pick from ready campaign content, cut it into short clips and post them to your page. No ideas or filming needed. The content is waiting for you.",
    tag: "Best for new pages and anyone who wants to start today",
    art: "clips",
  },
] as const;


function BannerArt() {
  return (
    <div aria-hidden className="relative h-[180px] w-[102px] overflow-hidden rounded-[16px] border-[5px] border-ink bg-surface-deep">
      <div className="absolute inset-x-2 top-3 h-1.5 rounded-full bg-ink/15" />
      <div className="absolute left-2 right-7 top-6 h-1.5 rounded-full bg-ink/15" />
      <div className="absolute inset-x-1.5 bottom-2.5 rounded-sm bg-ink py-1 text-center text-[8px] font-bold tracking-[0.14em] text-paper">
        BRAND
      </div>
    </div>
  );
}

function ClipsArt() {
  return (
    <div aria-hidden className="flex flex-col items-center gap-3">
      <div className="flex h-9 w-[132px] gap-[3px] rounded-sm bg-ink p-1.5">
        {[0.35, 0.7, 0.35, 0.7, 0.35].map((o, i) => (
          <div key={i} className="flex-1 rounded-[2px] bg-paper" style={{ opacity: o }} />
        ))}
      </div>
      <div className="flex gap-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-16 w-9 rounded-sm border-[3px] border-ink bg-surface-deep" />
        ))}
      </div>
    </div>
  );
}

export function TwoWaysToEarn() {
  return (
    <PinnedSection
      headingId="clip-ways"
      kicker="Two ways to earn"
      title="One campaign. Two ways to get paid."
      intro="Every Wondeed campaign comes in two formats. Pick the one that fits your page, or run both."
    >
      <div className="grid gap-4">
        {WAYS.map((w, i) => (
          <Reveal
            key={w.n}
            as="article"
            delay={i * 70}
            className="flex flex-col gap-7 rounded-card border border-line/10 bg-surface p-6 sm:flex-row md:p-8"
          >
            <div className="flex min-w-0 flex-1 flex-col">
              <span
                aria-hidden
                className="glass flex h-12 w-12 shrink-0 items-center justify-center rounded-full font-display text-lg font-semibold text-ink"
              >
                {w.n}
              </span>
              <h3 className="display mt-5 text-3xl">{w.title}</h3>
              <p className="mt-3 leading-relaxed text-ink-soft">{w.body}</p>
              <p className="mt-auto pt-6">
                <span className="inline-block rounded-full border border-line/10 bg-paper px-3.5 py-2 text-[13px] font-semibold text-ink">
                  {w.tag}
                </span>
              </p>
            </div>
            <div className="flex shrink-0 items-center justify-center sm:w-36">
              {w.art === "banner" ? <BannerArt /> : <ClipsArt />}
            </div>
          </Reveal>
        ))}
      </div>
    </PinnedSection>
  );
}

export function StartWhereYouAre() {
  return (
    <section aria-labelledby="clip-start" className="mx-auto max-w-site px-6 py-12 md:py-16">
      <Reveal as="p" className="micro-label">
        Start where you are
      </Reveal>
      <Reveal as="h2" delay={80} id="clip-start" className="display mt-4 max-w-3xl text-[clamp(2rem,5vw,3.5rem)]">
        Big page or no page. You can still earn.
      </Reveal>
      <div className="mt-10 grid gap-4 md:grid-cols-2">
        <Reveal as="article" className="rounded-card border border-line/15 p-8 md:p-10">
          <p className="micro-label">A</p>
          <h3 className="display mt-4 text-3xl md:text-4xl">Already have a page?</h3>
          <p className="mt-4 max-w-md text-[17px] leading-relaxed text-ink-soft">
            Use the audience you already built. Join a campaign, post on your TikTok, Reels, Shorts or
            X page, and start earning on the views you already get.
          </p>
        </Reveal>
        {/* Always black, like the final CTA; the hairline keeps it visible on dark mode's black paper. */}
        <Reveal as="article" delay={70} className="on-dark rounded-card border border-white/15 bg-black p-8 text-white md:p-10">
          <p className="micro-label !text-white/60">B</p>
          <h3 className="display mt-4 text-3xl !text-white md:text-4xl">No page yet?</h3>
          <p className="mt-4 max-w-md text-[17px] leading-relaxed text-white/75">
            Start from zero. Create a new TikTok, Instagram or YouTube page and post campaign content
            from day one. We pay on views, not followers.
          </p>
        </Reveal>
      </div>
    </section>
  );
}
