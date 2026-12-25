/**
 * Randomiser campaigns (#175): shared shapes for reels. Plain module (no
 * "use server") so client components and tests can import it.
 */

/** A reel handed to a clipper: a Drive link to a finished video. */
export type HeldReel = { reelId: string; driveUrl: string; title: string | null };

/** What Get a reel returns: a reel, or why there is none (posted every reel,
 *  or every reel they haven't posted is held by someone else right now). */
export type ReelClaim = { reel: HeldReel } | { reel: null; why: "posted_all" | "all_taken" };

/** Result of a brand's CSV upload. */
export type ReelUploadResult = { added: number; skipped: number; errors: string[] };

/** Admin ranking: one row per reel, total views of its approved clips. */
export type ReelRankRow = { reelId: string; driveUrl: string; title: string | null; clips: number; views: number };

/** Admin ranking: one row per approved clip that came from a reel. */
export type ReelClipRankRow = {
  clipId: string;
  postUrl: string;
  platform: string;
  clipper: string;
  driveUrl: string;
  views: number;
};

/** Platforms a randomiser submission may use (owner decision: no TikTok). */
export const REEL_PLATFORMS = ["instagram", "youtube"] as const;

/** Where a campaign's clips may be posted: a randomiser campaign drops every
 *  platform outside REEL_PLATFORMS (so no TikTok), whatever the brand ticked. */
export function postPlatforms<P extends string>(c: { platforms: P[]; randomiserEnabled?: boolean }): P[] {
  if (!c.randomiserEnabled) return c.platforms;
  return c.platforms.filter((p) => (REEL_PLATFORMS as readonly string[]).includes(p));
}
