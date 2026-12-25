/**
 * Randomiser campaigns (#175): the submit rule uploadClips applies. Pure,
 * tested (tests/reel-submit.test.ts).
 */
import { REEL_PLATFORMS } from "./reel-types.ts";

/** Also what Discord /submit users see. */
export const GET_REEL_FIRST = "Get a reel first: use /reel in Discord, or open this campaign on wondeed.com and press Get a reel.";
export const REEL_LINKS_RULE = "Randomiser campaigns take one Instagram link and/or one YouTube link.";

/** At most one link per REEL_PLATFORMS entry, nothing else. null (unrecognised
 *  link) is left for the normal link check, which has a clearer message. */
export function reelLinksProblem(platforms: readonly (string | null)[]): string | null {
  const seen = new Set<string>();
  for (const p of platforms) {
    if (p === null) continue;
    if (!(REEL_PLATFORMS as readonly string[]).includes(p) || seen.has(p)) return REEL_LINKS_RULE;
    seen.add(p);
  }
  return null;
}
