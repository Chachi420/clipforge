/**
 * Replies "Start clipping" when someone who isn't connected to Wondeed types
 * in our Discord. Slash commands and buttons don't need this (the website
 * answers those); ordinary messages only arrive over a live connection, so
 * this runs as its own small always-on process. See README.md.
 */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, Client, Events, GatewayIntentBits, PermissionFlagsBits } from "discord.js";
import { createNudger } from "./nudge.mjs";

function required(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing ${name}`);
    process.exit(1);
  }
  return value;
}

const token = required("DISCORD_BOT_TOKEN");
const guildId = required("DISCORD_GUILD_ID");
const secret = required("DISCORD_LISTENER_SECRET");
const site = (process.env.SITE_URL || "https://wondeed.com").replace(/\/$/, "");

async function isLinked(discordId) {
  const res = await fetch(`${site}/api/discord/linked?id=${discordId}`, {
    headers: { authorization: `Bearer ${secret}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`/api/discord/linked answered ${res.status}`);
  return (await res.json()).linked === true;
}

const shouldNudge = createNudger({ isLinked });
const button = new ActionRowBuilder().addComponents(
  new ButtonBuilder()
    .setStyle(ButtonStyle.Link)
    .setLabel("Start clipping")
    .setURL(`${site}/dashboard/connect-discord?start=1`)
);

// Neither intent is privileged: we need to know who posted, not what they wrote.
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages] });

client.once(Events.ClientReady, (c) => console.log(`Listening as ${c.user.tag}`));
client.on(Events.Error, (e) => console.error("discord client:", e.message));
client.on(Events.MessageCreate, async (message) => {
  try {
    const nudge = await shouldNudge({
      userId: message.author.id,
      inOurServer: message.guildId === guildId,
      bot: message.author.bot || Boolean(message.webhookId),
      system: message.system,
      staff: Boolean(message.member?.permissions.has(PermissionFlagsBits.ManageMessages)),
    });
    if (!nudge) return;
    await message.reply({
      content: "You're not connected to Wondeed yet. It takes 30 seconds, then you can start clipping.",
      components: [button],
      allowedMentions: { parse: [], repliedUser: true },
    });
  } catch (e) {
    console.error("nudge failed:", e.message);
  }
});

process.on("SIGTERM", () => client.destroy().finally(() => process.exit(0)));
await client.login(token);
