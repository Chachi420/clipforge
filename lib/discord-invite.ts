/**
 * Public invite to the Wondeed Discord server. Client-safe (not a secret):
 * NEXT_PUBLIC_DISCORD_INVITE_URL overrides it, otherwise the official invite.
 */
export const DISCORD_INVITE_URL =
  process.env.NEXT_PUBLIC_DISCORD_INVITE_URL || "https://discord.gg/Dtq3T2XUQ9";
