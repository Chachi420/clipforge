/**
 * Turns whatever a clipper typed into the one stored form of a handle
 * ("@name", lowercase). Both the website and the Discord bot connect and look
 * up accounts through this, so the same account can't exist twice with two
 * different verification codes. Throws a user-facing Error on bad input.
 */
const PROFILE_LINK = /^(?:https?:\/\/)?(?:www\.|m\.)?(?:instagram|youtube|tiktok|x|twitter)\.com\/([^/?#]*)/i;
// Instagram: letters, digits, "." and "_"; YouTube also "-". 30 max on both.
const HANDLE = /^[a-z0-9._-]{1,30}$/;

export function cleanHandle(input: string): string {
  const raw = input.trim();
  const fromLink = raw.match(PROFILE_LINK);
  // Platforms treat handles case-insensitively; one stored form avoids duplicates.
  const name = (fromLink ? fromLink[1] : raw).replace(/^@/, "").toLowerCase();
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
