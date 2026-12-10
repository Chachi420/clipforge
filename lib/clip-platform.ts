import type { Platform } from "./types";

/** Platform of a clip link, by its real hostname (not a substring), or null.
 *  "https://evil.example/instagram.com", "youtube.com.evil.example" and
 *  "box.com" are not platform links. */
export function detectPlatform(url: string): Platform | null {
  let host: string;
  try {
    host = new URL(url.trim()).hostname.toLowerCase();
  } catch {
    return null;
  }
  const on = (domain: string) => host === domain || host.endsWith(`.${domain}`);
  if (on("tiktok.com")) return "tiktok";
  if (on("instagram.com")) return "instagram";
  if (on("youtube.com") || on("youtu.be")) return "youtube";
  if (on("x.com") || on("twitter.com")) return "x";
  // Unknown — never default to a platform; the caller rejects with a
  // clear error instead of mislabeling rubbish as an X link.
  return null;
}
