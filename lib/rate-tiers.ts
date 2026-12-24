import type { RateTier } from "./types";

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
    const min = Number(t.minFollowers);
    return { min_followers: Number.isFinite(min) ? Math.max(0, Math.floor(min)) : 0, multiplier };
  });
}
