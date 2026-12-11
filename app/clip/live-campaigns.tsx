import { ArrowDown } from "lucide-react";
import CampaignCard from "@/components/CampaignCard";
import { DiscordCta } from "@/components/DiscordCta";
import { Reveal } from "@/components/motion";
import { DISCORD_INVITE_URL } from "@/lib/discord-invite";
import { formatCompact } from "@/lib/format";
import type { Campaign } from "@/lib/types";

const SECTION_ID = "live-campaigns";

/** Highest per-rate reward among live campaigns, for the hero pill. Pot campaigns skipped. */
function topRate(campaigns: Campaign[]): number {
  return Math.max(0, ...campaigns.filter((c) => c.payoutMode !== "pot").map((c) => c.ratePer100k));
}

/** Hero pill: "● 3 live campaigns · up to $40/100K ↓". Renders nothing when none are live. */
export function LiveCampaignsPill({ campaigns }: { campaigns: Campaign[] }) {
  if (campaigns.length === 0) return null;
  const rate = topRate(campaigns);
  return (
    <a
      href={`#${SECTION_ID}`}
      className="inline-flex items-center gap-2 rounded-full border border-line/15 bg-surface/80 px-4 py-2 text-sm font-semibold text-ink backdrop-blur-sm transition hover:border-ink/30"
    >
      <span className="relative flex h-2 w-2" aria-hidden>
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:hidden" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
      </span>
      {campaigns.length} live campaign{campaigns.length === 1 ? "" : "s"}
      {rate > 0 && <span className="text-ink-soft">· up to ${formatCompact(rate)}/100K</span>}
      <ArrowDown size={14} aria-hidden />
    </a>
  );
}

/** Live campaign cards; each opens Discord, where clippers join. Hidden when none are live. */
export function LiveCampaigns({ campaigns, fundedBrandIds }: { campaigns: Campaign[]; fundedBrandIds: Set<string> }) {
  if (campaigns.length === 0) return null;
  return (
    <section id={SECTION_ID} aria-labelledby="live-campaigns-heading" className="mx-auto max-w-site scroll-mt-24 px-6 py-12 md:py-16">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Reveal as="p" className="micro-label">
            Live now
          </Reveal>
          <Reveal as="h2" delay={80} id="live-campaigns-heading" className="display mt-4 max-w-2xl text-[clamp(2rem,5vw,3.5rem)]">
            Campaigns paying right now.
          </Reveal>
          <Reveal as="p" delay={140} className="mt-4 max-w-xl leading-relaxed text-ink-soft">
            Pick one and join through our Discord. That&apos;s where you get the brief and post your first clip.
          </Reveal>
        </div>
        <DiscordCta className="glass-btn min-h-[48px] shrink-0 px-6 py-3 text-sm" label="Join on Discord" iconSize={16} />
      </div>
      <div className="mt-10 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {campaigns.map((c) => (
          <CampaignCard
            key={c.id}
            campaign={c}
            funded={fundedBrandIds.has(c.brandId ?? "")}
            href={DISCORD_INVITE_URL}
            cta="Join on Discord"
          />
        ))}
      </div>
    </section>
  );
}
