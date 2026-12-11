import type { Platform } from "./types";

/**
 * Turns whatever a clipper typed into the one stored form of a handle
 * ("@name", lowercase). Both the website and the Discord bot connect and look
 * up accounts through this, so the same account can't exist twice with two
 * different verification codes. Throws a user-facing Error on bad input.
 */
const SITES: Record<Platform, string[]> = {
  instagram: ["instagram.com"],
  youtube: ["youtube.com"],
  tiktok: ["tiktok.com"],
  x: ["x.com", "twitter.com"],
};
// Paths that are not a profile: /p/<post>, /channel/<id>, /watch?v=... etc.
const NOT_A_PROFILE = new Set([
  "p", "reel", "reels", "tv", "stories", "explore", "accounts",
  "channel", "c", "user", "watch", "shorts", "live", "playlist", "results", "embed",
  "video", "status", "i", "home", "search",
]);
// Letters (any script, YouTube allows them), digits, ".", "_", "-". 30 max.
const HANDLE = /^[\p{L}\p{N}._-]{1,30}$/u;

const LINK_HELP = "Paste your profile link (like instagram.com/yourname) or just @yourname.";

function fromLink(platform: Platform, raw: string): string | null {
  // Handles may contain dots ("some.name"), so only "/", a scheme, "www." or
  // a bare site name ("instagram.com") marks a link.
  const bareSite = Object.values(SITES).flat().includes(raw.toLowerCase());
  if (!raw.includes("/") && !/^(https?:|www\.)/i.test(raw) && !bareSite) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new Error(LINK_HELP);
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m)\./, "");
  if (!SITES[platform].includes(host)) {
    throw new Error(`That link isn't a ${SITES[platform][0]} profile. ${LINK_HELP}`);
  }
  const first = decodeURIComponent(url.pathname.split("/")[1] ?? "");
  if (!first || NOT_A_PROFILE.has(first.toLowerCase())) throw new Error(LINK_HELP);
  return first;
}

export function cleanHandle(platform: Platform, input: string): string {
  const raw = input.trim();
  const name = (fromLink(platform, raw) ?? raw).replace(/^@/, "").toLowerCase();
  if (!HANDLE.test(name)) {
    throw new Error("Enter just your username, like @yourname (letters, numbers, dots, underscores).");
  }
  return `@${name}`;
}

/** Escape a handle for a case-insensitive exact match with PostgREST ilike
 *  ("_" is a wildcard there, and most handles contain one). */
export function ilikeExact(handle: string): string {
  return handle.replace(/[\\%_]/g, "\\$&");
}
