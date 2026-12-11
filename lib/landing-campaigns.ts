import type { Campaign } from "./types";

const MAX_CARDS = 6;

/**
 * Which live campaigns the landing page shows, best hook first.
 * Input is already filtered to active + not ended.
 */
export function pickLandingCampaigns(live: Campaign[], fundedBrandIds: Set<string>): Campaign[] {
  // Funded brands first (trust: "will I get paid?"), then the highest rate (the hook).
  // Pot campaigns have no comparable rate, so they sort last within their group.
  const funded = (c: Campaign) => (fundedBrandIds.has(c.brandId ?? "") ? 1 : 0);
  const rate = (c: Campaign) => (c.payoutMode === "pot" ? 0 : c.ratePer100k);
  return [...live].sort((a, b) => funded(b) - funded(a) || rate(b) - rate(a)).slice(0, MAX_CARDS);
}
