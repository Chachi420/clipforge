/**
 * Helpers for uploadClips (lib/actions.ts) that run before a clip is saved:
 * the duplicate-post check and the shared Apify lookup of post authors and
 * views. Plain module (no "use server"), so it can export sync helpers.
 */
import { detectPlatform } from "./clip-platform";
import { mediaKey } from "./media-key";
import { alreadyOwnedMessage, verifiedByAnotherUser } from "./account-ownership";
import type { Platform } from "./types";
import type { PostStats, ScrapedPlatform } from "./apify";

/** Shown when a campaign has reached its budget cap (lib/actions.ts uploadClips). */
export const CAMPAIGN_ENDED = "This campaign has ended: its budget has been reached, so it is not accepting more clips.";

export const ALREADY_SUBMITTED =
  "One of these posts has already been submitted. Each post can only be submitted once, so none of these links were added.";

/** Cap on the one Apify run that reads the author and views of an upload's
 *  links per platform. A run usually takes 20-60 s; past this Apify stops it
 *  and the links are held for manual review. */
const LOOKUP_TIMEOUT_SECONDS = 90;

type Db = { from: (table: string) => any };

/** Refuse posts that already hold a live clip, before any paid lookup runs.
 *  Mirrors the clips_one_per_post index (migration 031), which stays the
 *  authority if two uploads race. Also refuses a post this clipper already has
 *  in review: the index ignores those, because an unproven clip must not block
 *  the post's real author. */
export async function refuseAlreadySubmitted(svc: Db, urls: string[], userId: string): Promise<void> {
  const keys = urls.flatMap((u) => {
    const platform = detectPlatform(u);
    const key = platform ? mediaKey(platform, u) : null;
    return key ? [key] : [];
  });
  if (keys.length === 0) return;
  const { data, error } = await svc
    .from("clips")
    .select("id")
    .in("media_key", keys)
    .or(
      "tracking_status.in.(tracking,flagged),and(tracking_status.eq.pending_review,media_verified.eq.true)," +
        `and(tracking_status.eq.pending_review,user_id.eq.${userId})`
    )
    .limit(1);
  if (error) throw new Error("We couldn't check these links right now. Please try again.");
  if ((data ?? []).length > 0) throw new Error(ALREADY_SUBMITTED);
}

/** Keep the first link of each post: /reel/X and /p/X are the same one. Links
 *  that aren't a single post stay, so the upload can explain what's wrong. */
export function oneLinkPerPost(urls: string[]): string[] {
  const seen = new Set<string>();
  return urls.filter((u) => {
    const platform = detectPlatform(u);
    const key = (platform && mediaKey(platform, u)) || u;
    return seen.has(key) ? false : (seen.add(key), true);
  });
}

/** Refuse a post from a page another clipper has proven they own. */
export async function refuseOthersPage(svc: Db, platform: Platform, handle: string, userId: string): Promise<void> {
  if (await verifiedByAnotherUser(svc, platform, handle, userId)) throw new Error(alreadyOwnedMessage(handle));
}

/** The same for a YouTube channel, by its id: that survives a rename and is
 *  known even when the channel's handle can't be read. */
export async function refuseOthersChannel(svc: Db, channelId: string, userId: string): Promise<void> {
  const { data, error } = await svc
    .from("social_accounts")
    .select("handle")
    .eq("platform", "youtube")
    .eq("platform_user_id", channelId)
    .eq("verified", true)
    .neq("user_id", userId)
    .limit(1);
  if (error) throw new Error("We couldn't check these links right now. Please try again.");
  const taken = (data ?? [])[0] as { handle: string } | undefined;
  if (taken) throw new Error(alreadyOwnedMessage(taken.handle));
}

/**
 * One Apify run per platform for all of an upload's links, started the first
 * time a link of that platform needs it (so a bad earlier link costs nothing).
 * The answer is shared, failures included: a failed run sends the remaining
 * links to manual review instead of starting more paid runs.
 */
export function sharedPostLookup(urls: string[]): (platform: ScrapedPlatform) => Promise<Map<string, PostStats>> {
  const runs = new Map<ScrapedPlatform, Promise<Map<string, PostStats>>>();
  return (platform) => {
    let run = runs.get(platform);
    if (!run) {
      const mine = urls.filter((u) => detectPlatform(u) === platform && mediaKey(platform, u));
      run = import("./apify").then(({ fetchPostStats }) => fetchPostStats(platform, mine, LOOKUP_TIMEOUT_SECONDS));
      runs.set(platform, run);
    }
    return run;
  };
}
