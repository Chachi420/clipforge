#!/usr/bin/env node
/**
 * One-shot Wondeed Discord server setup. Safe to re-run: it only adds.
 * Roles and channels that already exist (matched by name) are left as they are.
 *
 *   node scripts/discord-setup.mjs
 *   node scripts/discord-setup.mjs --replace-commands   # also replace another bot's slash commands
 *
 * Needs DISCORD_APP_ID, DISCORD_BOT_TOKEN, DISCORD_GUILD_ID in the
 * environment or in .env.local. Creates:
 *   roles     Wondeed Staff, Clipper, Verified Clipper, Brand
 *   channels  WONDEED: #welcome #announcements #campaigns #clip-feed
 *                      #general #clip-help #support
 *             STAFF (private): #admin-review
 *   slash commands (lib/discord/commands.json), a permanent invite, and a
 *   welcome message. Prints the env vars to paste into Vercel.
 */
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// ── env ──
for (const f of [".env.local", ".env"]) {
  const p = join(root, f);
  if (!existsSync(p)) continue;
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const APP = process.env.DISCORD_APP_ID;
const TOKEN = process.env.DISCORD_BOT_TOKEN;
const GUILD = process.env.DISCORD_GUILD_ID;
const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://wondeed.com").replace(/\/+$/, "");
if (!APP || !TOKEN || !GUILD) {
  console.error("Set DISCORD_APP_ID, DISCORD_BOT_TOKEN and DISCORD_GUILD_ID (env or .env.local) first.");
  process.exit(1);
}

async function api(method, path, body) {
  for (;;) {
    const res = await fetch(`https://discord.com/api/v10${path}`, {
      method,
      headers: { Authorization: `Bot ${TOKEN}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 429) {
      const j = await res.json();
      await new Promise((r) => setTimeout(r, Math.ceil((j.retry_after ?? 1) * 1000)));
      continue;
    }
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text}`);
    return text ? JSON.parse(text) : null;
  }
}

const P = { VIEW: 1n << 10n, SEND: 1n << 11n, EMBED: 1n << 14n, HISTORY: 1n << 16n, REACT: 1n << 6n, THREADS: 1n << 38n };
const bits = (...xs) => xs.reduce((a, b) => a | b, 0n).toString();

const me = await api("GET", "/users/@me");
const guild = await api("GET", `/guilds/${GUILD}`);
console.log(`Bot ${me.username} → server "${guild.name}"`);

// ── roles ──
const roles = await api("GET", `/guilds/${GUILD}/roles`);
async function role(name, color, hoist = true) {
  const found = roles.find((r) => r.name === name);
  if (found) return found;
  const r = await api("POST", `/guilds/${GUILD}/roles`, { name, color, hoist, mentionable: false });
  console.log(`  + role ${name}`);
  return r;
}
const staff = await role("Wondeed Staff", 0x111111);
const clipper = await role("Clipper", 0x5865f2);
const verified = await role("Verified Clipper", 0x22a559);
const brand = await role("Brand", 0xe0a106);
const everyone = GUILD; // @everyone role id == guild id

// ── channels ──
const channels = await api("GET", `/guilds/${GUILD}/channels`);
const botAllow = { id: me.id, type: 1, allow: bits(P.VIEW, P.SEND, P.EMBED, P.HISTORY), deny: "0" };
const readOnly = [
  { id: everyone, type: 0, allow: bits(P.VIEW, P.HISTORY, P.REACT), deny: bits(P.SEND, P.THREADS) },
  { id: staff.id, type: 0, allow: bits(P.SEND), deny: "0" },
  botAllow,
];
const privateStaff = [
  { id: everyone, type: 0, allow: "0", deny: bits(P.VIEW) },
  { id: staff.id, type: 0, allow: bits(P.VIEW, P.SEND, P.HISTORY), deny: "0" },
  botAllow,
];
const kept = [];
const created = new Set();
async function channel(name, type, parent_id, overwrites, topic) {
  const found = channels.find((c) => c.name === name && c.type === type);
  if (found) {
    // Someone set this channel up already: its permissions are theirs.
    if (type !== 4) kept.push(`#${name}`);
    return found;
  }
  const c = await api("POST", `/guilds/${GUILD}/channels`, {
    name,
    type,
    parent_id,
    permission_overwrites: overwrites,
    topic,
  });
  console.log(`  + ${type === 4 ? "category" : "#"}${name}`);
  created.add(c.id);
  return c;
}
const catMain = await channel("WONDEED", 4, undefined, []);
const welcome = await channel("welcome", 0, catMain.id, readOnly, "Start here: link your Wondeed account and get your roles.");
await channel("announcements", 0, catMain.id, readOnly, "Wondeed news and updates.");
const campaigns = await channel("campaigns", 0, catMain.id, readOnly, "New campaigns are posted here automatically. Press Join to join.");
const clipFeed = await channel("clip-feed", 0, catMain.id, readOnly, "Approved clips from Wondeed clippers.");
await channel("general", 0, catMain.id, [], "Chat with other clippers. Try /campaigns, /submit, /clips, /earnings.");
await channel("clip-help", 0, catMain.id, [], "Editing tips, feedback and questions about campaigns.");
await channel("support", 0, catMain.id, [], "Account, payout and verification help.");
const catStaff = await channel("STAFF", 4, undefined, privateStaff);
const adminReview = await channel("admin-review", 0, catStaff.id, privateStaff, "Clips, accounts, campaigns and payouts to review.");

if (kept.length) {
  console.log(`  • already there, permissions untouched: ${kept.join(", ")}`);
  console.log("    Check the bot can view and send in the ones it posts to (#campaigns, #clip-feed, #admin-review).");
}

// Review messages carry payout addresses: never point them at a channel everyone can read.
const reviewIsPrivate =
  created.has(adminReview.id) ||
  (adminReview.permission_overwrites ?? []).some((o) => o.id === everyone && (BigInt(o.deny) & P.VIEW) !== 0n);
if (!reviewIsPrivate) {
  console.log("  ! #admin-review already exists and everyone can read it. Make it private, then run this again.");
}

// ── slash commands (guild-scoped: available instantly) ──
const commands = JSON.parse(readFileSync(join(root, "lib/discord/commands.json"), "utf8"));
const commandsPath = `/applications/${APP}/guilds/${GUILD}/commands`;
// Registering replaces the whole set, so another bot's commands would vanish.
const foreign = (await api("GET", commandsPath)).filter((c) => !commands.some((ours) => ours.name === c.name));
if (foreign.length && !process.argv.includes("--replace-commands")) {
  console.log(`  ! slash commands NOT registered. The server has ${foreign.map((c) => `/${c.name}`).join(" ")}.`);
  console.log("    Run again with --replace-commands once you've switched to the website's bot.");
} else {
  await api("PUT", commandsPath, commands);
  console.log(`  ✓ ${commands.length} slash commands registered`);
}

// ── invite ──
const invite = await api("POST", `/channels/${welcome.id}/invites`, { max_age: 0, max_uses: 0, unique: false });
const inviteUrl = `https://discord.gg/${invite.code}`;

// ── welcome message (once) ──
if (created.has(welcome.id)) {
  await api("POST", `/channels/${welcome.id}/messages`, {
    embeds: [
      {
        title: "Welcome to Wondeed 👋",
        description:
          "Wondeed pays clippers for views. Everything on the website works here too:\n\n" +
          "**1.** Sign in to Wondeed **with Discord** (or link Discord in Settings) — you'll get the **Clipper** role.\n" +
          "**2.** Optional: `/accounts connect` your Instagram / YouTube and verify it → **Verified Clipper**.\n" +
          "**3.** `/campaigns` to join one, `/submit` your clip links.\n" +
          "**4.** `/clips` and `/earnings` to track views and payouts. Reviews and payouts arrive by DM.\n\n" +
          "You must be in this server to post clips on Wondeed.",
        color: 0x111111,
      },
    ],
    components: [
      {
        type: 1,
        components: [
          { type: 2, style: 5, label: "Sign in with Discord", url: `${SITE}/login` },
          { type: 2, style: 5, label: "Link Discord (Google users)", url: `${SITE}/dashboard/settings#discord` },
        ],
      },
    ],
  });
  console.log("  ✓ welcome message posted");
}

const perms = (1n | 16n | 1024n | 2048n | 16384n | 65536n | 268435456n).toString();
console.log(`
Done. Add these to Vercel (Project → Settings → Environment Variables) and .env.local:

DISCORD_GUILD_ID=${GUILD}
DISCORD_CHANNEL_CAMPAIGNS=${campaigns.id}
DISCORD_CHANNEL_CLIP_FEED=${clipFeed.id}
DISCORD_CHANNEL_ADMIN_REVIEW=${reviewIsPrivate ? adminReview.id : ""}
DISCORD_ROLE_CLIPPER=${clipper.id}
DISCORD_ROLE_VERIFIED=${verified.id}
DISCORD_ROLE_BRAND=${brand.id}
NEXT_PUBLIC_DISCORD_INVITE_URL=${inviteUrl}

Remember: give yourself the "Wondeed Staff" role, and keep the bot's own role
ABOVE Clipper / Verified Clipper / Brand (Server Settings → Roles) so it can
assign them.
(Bot invite link, if needed: https://discord.com/oauth2/authorize?client_id=${APP}&scope=bot%20applications.commands&permissions=${perms})
`);
