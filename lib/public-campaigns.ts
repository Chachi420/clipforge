import type { Campaign } from "./types";

/** Open to new clippers right now: active and days left. Private/paused/ended excluded. */
export function isJoinable(c: Campaign): boolean {
  return c.status === "active" && c.daysLeft > 0;
}

/**
 * Order for the public campaign list, best hook first: funded brands first
 * (trust: "will I actually get paid?"), then the highest rate (the hook).
 * Pot campaigns have no comparable rate, so they sort last within their group.
 */
export function rankCampaigns(campaigns: Campaign[], fundedBrandIds: Set<string>): Campaign[] {
  const funded = (c: Campaign) => (fundedBrandIds.has(c.brandId ?? "") ? 1 : 0);
  const rate = (c: Campaign) => (c.payoutMode === "pot" ? 0 : c.ratePer100k);
  return [...campaigns].sort((a, b) => funded(b) - funded(a) || rate(b) - rate(a));
}

/**
 * A campaign as sent to a public page: every money field removed on the
 * server. Hiding them in the card isn't enough, because a client component's
 * props ship to the browser in the page data. Rank first: ranking uses the rate.
 * The budget bar keeps its percent, which the brand chose to show.
 * Product rule (20 Dec 2026): rates and budgets are for signed-in clippers only.
 */
export function withoutMoney(c: Campaign): Campaign {
  const budgetProgress = c.budgetProgress && { pct: c.budgetProgress.pct };
  return { ...c, budgetProgress, budgetRatio: undefined, ratioPreview: undefined, ratePer100k: 0, platformRates: undefined, budgetCap: undefined, potValue: undefined, bountyPot: undefined, maxPaidViewsPerClip: undefined };
}
