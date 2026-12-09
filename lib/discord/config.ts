import { DISCORD_INVITE_URL } from "@/lib/discord-invite";

/**
 * Discord integration settings, all from env vars (see DISCORD_SETUP.md).
 * Server-only: the bot token must never reach a client bundle.
 */
export const discord = {
  appId: process.env.DISCORD_APP_ID ?? "",
  publicKey: process.env.DISCORD_PUBLIC_KEY ?? "",
  botToken: process.env.DISCORD_BOT_TOKEN ?? "",
  guildId: process.env.DISCORD_GUILD_ID ?? "",
  channels: {
    campaigns: process.env.DISCORD_CHANNEL_CAMPAIGNS ?? "",
    clipFeed: process.env.DISCORD_CHANNEL_CLIP_FEED ?? "",
    adminReview: process.env.DISCORD_CHANNEL_ADMIN_REVIEW ?? "",
  },
  roles: {
    clipper: process.env.DISCORD_ROLE_CLIPPER ?? "",
    verified: process.env.DISCORD_ROLE_VERIFIED ?? "",
    brand: process.env.DISCORD_ROLE_BRAND ?? "",
  },
};

/** True when the bot can talk to Discord at all. */
export function discordEnabled(): boolean {
  return Boolean(discord.botToken && discord.guildId);
}

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://wondeed.com").replace(/\/+$/, "");
}

export function inviteUrl(): string {
  return DISCORD_INVITE_URL;
}

/** OAuth scopes requested when signing in / linking with Discord.
 *  guilds.join lets Wondeed add the clipper to the server automatically. */
export const DISCORD_OAUTH_SCOPES = "identify email guilds.join";
