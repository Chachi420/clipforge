import type { RateTier } from "./types";

/** campaign_rate_tiers.min_followers is a Postgres int. */
const MAX_MIN_FOLLOWERS = 2_147_483_647;

/**
 * Follower rate tiers as stored. The multiplier may be any finite number
 * above 0, with no upper limit (owner decision, #152); the 049 CHECK
 * enforces the same rule for every writer. Throws a user-facing Error.
 */
export function cleanRateTiers(tiers: RateTier[]): { min_followers: number; multiplier: number }[] {
  return tiers.map((t) => {
    const multiplier = Number(t.multiplier);
    if (!Number.isFinite(multiplier) || multiplier <= 0) {
      throw new Error("Each tier's multiplier must be a number above 0.");
    }
    // Every value the database would refuse is refused here, so updateCampaignSettings
    // never deletes the old tiers and then fails to insert the new ones.
    const min = Math.max(0, Math.floor(Number(t.minFollowers)));
    if (!Number.isFinite(min) || min > MAX_MIN_FOLLOWERS) {
      throw new Error("Each tier's follower count must be a whole number of followers.");
    }
    return { min_followers: min, multiplier };
  });
}
