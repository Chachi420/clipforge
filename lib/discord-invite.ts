/**
 * Public invite to the Wondeed Discord server. Client-safe (not a secret):
 * NEXT_PUBLIC_DISCORD_INVITE_URL overrides it, otherwise the official invite.
 */
export const DISCORD_INVITE_URL =
  process.env.NEXT_PUBLIC_DISCORD_INVITE_URL || "https://discord.gg/Dtq3T2XUQ9";

/**
 * What the site's Join buttons link to. It redirects to the invite (see
 * app/go/discord/route.ts) so each click is counted, and `from` names the
 * button so the request logs say which one it was.
 */
export function discordGo(from: string): string {
  return `/go/discord?from=${encodeURIComponent(from)}`;
}
