/**
 * Which post a clip link points to, as "<platform>:<id>", or null when the
 * link is not a single post's own address. Stored on clips.media_key, where a
 * unique index allows one live clip per post (migration 031).
 *
 * YouTube uses the same id parser as the ownership and stats checks, so the
 * post that is checked is the post that is recorded.
 */
import { detectPlatform } from "./clip-platform.ts";
import { extractYouTubeVideoId } from "./youtube.ts";
import type { Platform } from "./types";

// instagram.com/reel/CODE, /p/CODE, optionally under a username. Share links
// (/share/...) carry a token that differs from the post's code, so no match.
const INSTAGRAM_POST = /^\/(?:(?!share\/)[A-Za-z0-9_.]+\/)?(?:reel|reels|p|tv)\/([A-Za-z0-9_-]+)\/?$/;
// tiktok.com/@user/video/ID (or /photo/ID). Short links (vm.tiktok.com/...)
// hide the id behind a redirect, so they don't match.
const TIKTOK_POST = /^\/@[^/]+\/(?:video|photo)\/(\d+)\/?$/;

export function mediaKey(platform: Platform, url: string): string | null {
  if (detectPlatform(url) !== platform) return null;
  if (platform === "youtube") {
    const id = extractYouTubeVideoId(url);
    return id ? `youtube:${id}` : null;
  }
  if (platform === "instagram") {
    const code = new URL(url.trim()).pathname.match(INSTAGRAM_POST)?.[1];
    return code ? `instagram:${code}` : null;
  }
  if (platform === "tiktok") {
    const id = new URL(url.trim()).pathname.match(TIKTOK_POST)?.[1];
    return id ? `tiktok:${id}` : null;
  }
  return null;
}
