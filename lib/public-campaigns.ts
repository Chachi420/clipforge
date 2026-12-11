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
