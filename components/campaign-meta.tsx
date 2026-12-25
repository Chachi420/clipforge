import {
  Instagram,
  Music2,
  Twitter,
  Youtube,
  type LucideIcon,
} from "lucide-react";
import {
  CAMPAIGN_STATUS_LABELS,
  PLATFORM_LABELS,
  type Campaign,
  type Platform,
} from "@/lib/types";
import { formatCompact, formatMoney } from "@/lib/format";
import { formatPayoutMethods } from "@/lib/campaign-payout-methods";
import { postPlatforms } from "@/lib/reel-types";

/** The scan cron pauses a campaign when its days run out; 0 days = ended. */
export function isEnded(c: Campaign): boolean {
  return c.daysLeft <= 0;
}

export function statusLabel(c: Campaign): string {
  return isEnded(c) ? "Ended" : CAMPAIGN_STATUS_LABELS[c.status];
}

/** Reward line. Legacy pot rows never fall back to a $0 rate. */
export function rewardText(c: Campaign, per = "/100K"): string {
  if (isEnded(c)) return "Ended";
  if (c.payoutMode === "pot")
    return c.potValue ? `$${formatCompact(c.potValue)} pot` : "TBA";
  return `$${formatCompact(c.ratePer100k)}${per}`;
}

export function budgetText(c: Campaign): string {
  if (isEnded(c)) return "Ended";
  if (!(c.budgetCap != null && c.budgetCap > 0)) return "No cap";
  return formatMoney(c.budgetCap);
}

const PLATFORM_ICON: Record<Platform, LucideIcon> = {
  youtube: Youtube,
  instagram: Instagram,
  tiktok: Music2,
  x: Twitter,
};

export const chipCls =
  "inline-flex items-center gap-1 rounded-full border border-line/15 px-2.5 py-1 text-xs font-semibold text-ink-soft";

/** Overlay chip on top of a cover image (readable on any photo). */
export const coverChipCls =
  "inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-xs font-bold text-white backdrop-blur-sm";

export function PlatformChips({ platforms }: { platforms: Platform[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Platforms">
      {platforms.map((p) => {
        const Icon = PLATFORM_ICON[p] ?? Music2;
        return (
          <li key={p} className={chipCls}>
            <Icon size={12} aria-hidden /> {PLATFORM_LABELS[p] ?? p}
          </li>
        );
      })}
    </ul>
  );
}

/** Requirement lines for the overlay checklist, built from campaign fields. */
export function requirementLines(c: Campaign): string[] {
  const lines = [
    `Post on ${postPlatforms(c).map((p) => PLATFORM_LABELS[p] ?? p).join(", ")}`,
  ];
  lines.push(
    c.minViewsTotal > 0
      ? `Min ${formatCompact(c.minViewsTotal)} total views to qualify`
      : "No minimum views to qualify",
  );
  if (c.minViewsPerPost > 0)
    lines.push(
      `Each post needs ${formatCompact(c.minViewsPerPost)}+ views to count`,
    );
  if (c.minDurationSec || c.maxDurationSec) {
    const min = c.minDurationSec ? `${c.minDurationSec}s` : null;
    const max = c.maxDurationSec ? `${c.maxDurationSec}s` : null;
    lines.push(
      `Clip length ${min && max ? `${min}–${max}` : min ? `${min}+` : `up to ${max}`}`,
    );
  }
  const tags = [...(c.requiredHashtags ?? []), ...(c.requiredTags ?? [])];
  if (tags.length > 0) lines.push(`Include ${tags.join(" ")}`);
  if (c.eligibilityType === "followers" && c.minFollowers)
    lines.push(
      `${formatCompact(c.minFollowers)}+ followers on a verified account`,
    );
  if (c.eligibilityType === "engagement" && c.minAvgViews)
    lines.push(`${formatCompact(c.minAvgViews)}+ average views per clip`);
  if (c.eligibilityType === "invite_only") lines.push("Invite only");
  lines.push(`Paid by ${formatPayoutMethods(c.payoutMethods)}`);
  return lines;
}

/** The card (button, or link once joined) for a slug (CampaignGrid morphs it, the overlay refocuses it). */
export function cardEl(slug: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `[data-campaign-card="${CSS.escape(slug)}"]`,
  );
}
