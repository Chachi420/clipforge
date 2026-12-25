/**
 * Discord → Website. Every slash command, button, select menu and modal
 * from the Wondeed server lands here (via app/api/discord/interactions).
 *
 * The bot never has its own business logic: it calls the SAME server
 * actions the website uses, inside runAsUser() (lib/actor.ts), so every rule
 * — eligibility, verified-account checks, Discord gate, admin gate, RLS and
 * DB triggers — is identical on both sides, and data is shared: whatever you
 * do in Discord shows up on the website and vice versa.
 */
import { botActingConfigured, runAsUser } from "../actor";
import { createServiceClient } from "../supabase/service";
import { discord } from "./config";
import { refreshGuildMembership, syncMemberRoles, userIdForDiscord } from "./link";
import {
  button,
  COLOR,
  cut,
  embed,
  EPHEMERAL,
  linkButton,
  money,
  note,
  num,
  payRow,
  row,
  select,
  site,
  STATUS_LABEL,
  Style,
} from "./ui";
import { CONNECTABLE_PLATFORMS, PAYOUT_METHOD_LABELS, PLATFORM_LABELS, type Platform, type PayoutMethod } from "../types";
import { MIN_PAYOUT_USD, payoutStep } from "../payout-math";
import { summarizePayouts } from "../payout-history";
import { maskIdentifier } from "../payout-methods";
import { payoutHint } from "./payout-hint";
import { connectPath } from "./connect-gate";
import { call } from "../action-result";
import { cleanHandle, ilikeExact } from "../handle";
import { detectPlatform } from "../clip-platform";
import { dropHidden } from "../campaign-visibility";
import { forViewer } from "../budget-display";
import { reviewPromise, reviewReason } from "../clip-status";
import { postPlatforms } from "../reel-types";

// ── Types ─────────────────────────────────────────────────────

export type Interaction = {
  id: string;
  type: number;
  token: string;
  guild_id?: string;
  channel_id?: string;
  member?: { user: DiscordUser; roles?: string[] };
  user?: DiscordUser;
  data?: {
    name?: string;
    options?: Option[];
    custom_id?: string;
    component_type?: number;
    values?: string[];
    components?: { components: { custom_id: string; value: string }[] }[];
  };
  message?: { id: string; content?: string; embeds?: any[]; components?: any[] };
};
type DiscordUser = { id: string; username: string; global_name?: string | null };
type Option = { name: string; type: number; value?: any; focused?: boolean; options?: Option[] };

/** What the route should answer immediately; `work` (if any) finishes later. */
export type Plan = {
  immediate: any;
  work?: () => Promise<any>; // returns the message payload for the deferred response
};

const CallbackType = {
  PONG: 1,
  MESSAGE: 4,
  DEFERRED_MESSAGE: 5,
  DEFERRED_UPDATE: 6,
  UPDATE: 7,
  AUTOCOMPLETE: 8,
  MODAL: 9,
};

// ── Helpers ───────────────────────────────────────────────────

function discordUserOf(i: Interaction): DiscordUser | null {
  return i.member?.user ?? i.user ?? null;
}

function flatOptions(opts: Option[] | undefined): { sub: string | null; values: Record<string, any> } {
  if (!opts || opts.length === 0) return { sub: null, values: {} };
  if (opts[0].type === 1 || opts[0].type === 2) {
    const inner = flatOptions(opts[0].options);
    return { sub: opts[0].name, values: inner.values };
  }
  const values: Record<string, any> = {};
  for (const o of opts) values[o.name] = o.value;
  return { sub: null, values };
}

// The same link for everyone. It carries no identity: the clipper proves their
// Discord by authorizing it in their own browser on the connect screen.
const notLinked = () =>
  note("You're not connected to Wondeed yet. It takes 30 seconds, then you can start clipping.", [
    row(linkButton("Start clipping", site(connectPath({ start: true })))),
  ]);

function errorText(e: unknown): string {
  const m = (e as Error)?.message || "Something went wrong.";
  if (m.includes("NEXT_REDIRECT")) return "Please sign in on the website first.";
  return m;
}

/** A clicker who is in the server is, by definition, a member: record it. */
async function markInGuild(discordId: string, guildId?: string) {
  if (!guildId || guildId !== discord.guildId) return;
  const svc = createServiceClient();
  if (!svc) return;
  await svc
    .from("profiles")
    .update({ discord_in_guild: true })
    .eq("discord_id", discordId)
    .eq("discord_in_guild", false);
}

const actions = () => import("../actions");
const reels = () => import("../reel-actions");
const admin = () => import("../admin-actions");
const brandActs = () => import("../brand-actions");
const db = () => import("../db");
const brandDb = () => import("../brand-db");

// ── Entry point ───────────────────────────────────────────────

export async function planInteraction(i: Interaction): Promise<Plan> {
  if (i.type === 1) return { immediate: { type: CallbackType.PONG } };

  const du = discordUserOf(i);
  if (!du) return { immediate: { type: CallbackType.MESSAGE, data: note("Unknown user.") } };

  if (i.type === 4) {
    return { immediate: { type: CallbackType.AUTOCOMPLETE, data: { choices: await autocomplete(i, du) } } };
  }

  // Buttons that open a form must answer with the modal right away.
  const cid = i.data?.custom_id ?? "";
  if (i.type === 3 && cid.startsWith("adm:acct:approve:")) {
    return {
      immediate: {
        type: CallbackType.MODAL,
        data: {
          custom_id: `admm:acct:approve:${cid.split(":")[3]}`,
          title: "Approve social account",
          components: [
            row({
              type: 4,
              custom_id: "followers",
              label: "Follower count",
              style: 1,
              min_length: 1,
              max_length: 12,
              placeholder: "e.g. 12500",
              required: true,
            }),
          ],
        },
      },
    };
  }
  if (i.type === 3 && cid.startsWith("adm:camp:reject:")) {
    return {
      immediate: {
        type: CallbackType.MODAL,
        data: {
          custom_id: `admm:camp:reject:${cid.split(":")[3]}`,
          title: "Reject campaign brief",
          components: [
            row({
              type: 4,
              custom_id: "reason",
              label: "Reason (sent to the brand)",
              style: 2,
              max_length: 1000,
              required: false,
            }),
          ],
        },
      },
    };
  }

  // Everything else is deferred: Discord allows 3 s for the first answer,
  // and uploads/verification can take longer.
  const updatesMessage =
    (i.type === 3 || i.type === 5) &&
    (cid.startsWith("adm:") || cid.startsWith("admm:") || cid.startsWith("brand:"));
  const publicReply = i.type === 2 && i.data?.name === "leaderboard";

  return {
    immediate: updatesMessage
      ? { type: CallbackType.DEFERRED_UPDATE }
      : { type: CallbackType.DEFERRED_MESSAGE, data: { flags: publicReply ? 0 : EPHEMERAL } },
    work: async () => {
      try {
        await markInGuild(du.id, i.guild_id).catch(() => {});
        if (i.type === 2) return await runCommand(i, du);
        if (i.type === 3 || i.type === 5) return await runComponent(i, du, cid);
        return note("Unsupported interaction.");
      } catch (e) {
        console.error("[discord] interaction failed:", e);
        if (updatesMessage) return withStatus(i, `⚠️ ${errorText(e)}`);
        return note(`⚠️ ${errorText(e)}`);
      }
    },
  };
}

/** Run `fn` as the linked Wondeed user, or return the "link first" note. */
async function asLinked(du: DiscordUser, fn: (userId: string) => Promise<any>) {
  const userId = await userIdForDiscord(du.id);
  if (!userId) return notLinked();
  if (!botActingConfigured()) return note("The Wondeed bot isn't fully configured yet (missing SUPABASE_JWT_SECRET).");
  return runAsUser(userId, () => fn(userId));
}

// ── Slash commands ────────────────────────────────────────────

async function runCommand(i: Interaction, du: DiscordUser) {
  const name = i.data?.name ?? "";
  const { sub, values } = flatOptions(i.data?.options);

  switch (name) {
    case "link":
      return cmdLink(du);
    case "leaderboard":
      return cmdLeaderboard();
    case "campaigns":
      return cmdCampaigns(du);
    case "join":
      return asLinked(du, (uid) => doJoin(uid, String(values.campaign ?? "")));
    case "reel":
      return asLinked(du, () => cmdReel(String(values.campaign ?? "")));
    case "submit":
      return asLinked(du, (uid) =>
        cmdSubmit(uid, String(values.campaign ?? ""), values.platform ? String(values.platform) : null, String(values.links ?? ""))
      );
    case "clips":
      return asLinked(du, cmdClips);
    case "earnings":
      return asLinked(du, cmdEarnings);
    case "accounts":
      if (sub === "connect")
        return asLinked(du, () => cmdConnect(String(values.platform), String(values.handle ?? "")));
      return asLinked(du, cmdAccounts);
    case "payout-method":
      if (sub === "add")
        return asLinked(du, () => cmdAddPayout(values.type as PayoutMethod, String(values.identifier ?? "")));
      return asLinked(du, cmdPayouts);
    case "notifications":
      return asLinked(du, cmdNotifications);
    case "profile":
      return asLinked(du, cmdProfile);
    case "admin":
      return asLinked(du, () => cmdAdmin(sub ?? "overview"));
    case "brand":
      return asLinked(du, (uid) => cmdBrand(uid, sub ?? "stats"));
    default:
      return note("Unknown command.");
  }
}

async function cmdLink(du: DiscordUser) {
  const userId = await userIdForDiscord(du.id);
  if (!userId) return notLinked();
  const status = await refreshGuildMembership(userId);
  await syncMemberRoles(userId).catch(() => {});
  return note(
    status.inGuild
      ? "✅ Your Discord is linked to Wondeed and you're in the server. You can post clips with `/submit`."
      : "Your Discord is linked, but you're not in the Wondeed server yet — join it to post clips.",
    [row(linkButton("Open Wondeed", site("/dashboard")))]
  );
}

async function cmdCampaigns(du: DiscordUser) {
  const userId = await userIdForDiscord(du.id);
  const load = async () => {
    const { getCampaigns } = await db();
    return getCampaigns(userId ?? undefined);
  };
  const all = userId && botActingConfigured() ? await runAsUser(userId, load) : await loadPublicCampaigns(userId);
  const live = all.filter((c) => c.status === "active").sort((a, b) => b.ratePer100k - a.ratePer100k);
  if (live.length === 0) return note("No live campaigns right now — new ones are posted in the campaigns channel.");
  const top = live.slice(0, 10);
  const lines = top.map(
    (c) =>
      `${c.isJoined ? "✅" : "•"} **[${cut(c.name, 60)}](${site(`/dashboard/campaigns/${c.slug}`)})** — ${money(
        c.ratePer100k
      )}/100k · ${postPlatforms(c).map((p) => PLATFORM_LABELS[p] ?? p).join(", ")}${c.randomiserEnabled ? " · 🎲 reels" : ""}`
  );
  const joinable = top.filter((c) => !c.isJoined);
  return {
    embeds: [
      embed({
        title: "Live campaigns",
        description: lines.join("\n") + (live.length > 10 ? `\n…and ${live.length - 10} more on the website.` : ""),
        color: COLOR.ok,
        footer: "✅ = joined · Pick one below to join",
      }),
    ],
    components: [
      ...(joinable.length > 0 && userId
        ? [
            select(
              "joinsel",
              "Join a campaign…",
              joinable.map((c) => ({ label: c.name, value: c.id, description: `${money(c.ratePer100k)} per 100k views` }))
            ),
          ]
        : []),
      row(linkButton("Browse on Wondeed", site("/dashboard/campaigns"))),
    ],
    flags: EPHEMERAL,
  };
}

/** Campaign list read with the service role. Unlinked members see every live
 *  campaign (like the public pages); linked ones get the follower rule. */
async function loadPublicCampaigns(userId: string | null) {
  const svc = createServiceClient();
  if (!svc) return [];
  const { toCampaign } = await db();
  const { data } = await svc.from("campaigns").select("*").eq("status", "active");
  // Bot replies are never an admin preview: forViewer(…, false) also drops the stored ratio.
  const campaigns = (data ?? []).map((r: any) => forViewer(toCampaign(r), false));
  return userId ? dropHidden(svc, userId, campaigns) : campaigns;
}

type ResolvedCampaign = { id: string; name: string; slug: string; randomiser_enabled: boolean };
const CAMPAIGN_REF = "id, name, slug, randomiser_enabled";

async function resolveCampaignId(input: string): Promise<ResolvedCampaign | null> {
  const svc = createServiceClient();
  if (!svc || !input) return null;
  const q = input.trim();
  if (/^[0-9a-f-]{36}$/i.test(q)) {
    const { data } = await svc.from("campaigns").select(CAMPAIGN_REF).eq("id", q).neq("status", "pending").maybeSingle();
    return (data as any) ?? null;
  }
  const { data } = await svc
    .from("campaigns")
    .select(CAMPAIGN_REF)
    .neq("status", "pending")
    .or(`slug.eq.${q.replace(/[,()]/g, "")},name.ilike.${q.replace(/[,()%*]/g, "")}`)
    .limit(1);
  return ((data ?? [])[0] as any) ?? null;
}

async function doJoin(_uid: string, campaign: string) {
  const c = await resolveCampaignId(campaign);
  if (!c) return note("Campaign not found. Use `/campaigns` to pick one.");
  const { joinCampaign } = await actions();
  await call(joinCampaign(c.id));
  return note(`✅ You joined **${c.name}**. Post clips with \`/submit\` (or on the website).`, [
    row(linkButton("Campaign details", site("/dashboard/campaigns"))),
  ]);
}

/** `platform` is null from a server whose /submit predates the option. */
async function cmdSubmit(_uid: string, campaign: string, platform: string | null, links: string) {
  const urls = links.split(/[\s,]+/).map((u) => u.trim()).filter((u) => /^https?:\/\//i.test(u));
  if (urls.length === 0) return note("Paste at least one full post link (https://…), separated by commas.");
  const c = await resolveCampaignId(campaign);
  if (!c) return note("Campaign not found. Use `/campaigns` to see the ones you've joined.");
  // A randomiser reel goes up as one Instagram and/or one YouTube link in one
  // submit, so the picked platform doesn't limit it; uploadClips checks the links.
  if (platform && !c.randomiser_enabled) {
    // The website reads each link's platform itself; this catches a clipper
    // pasting the wrong account's links before anything is checked or paid for.
    const label = PLATFORM_LABELS[platform as Platform] ?? platform;
    const others = urls.filter((u) => detectPlatform(u) !== platform);
    if (others.length > 0) {
      return note(`You picked **${label}**, but ${others.length === 1 ? "this link isn't" : "these links aren't"} ${label}:\n${others.map((u) => `• ${cut(u, 100)}`).join("\n")}\nSubmit each platform's links separately.`);
    }
  }
  const { uploadClips } = await actions();
  const res = await call(uploadClips(c.id, urls));
  return note(
    `✅ ${res.inserted} clip${res.inserted === 1 ? "" : "s"} submitted to **${c.name}**.` +
      (c.randomiser_enabled ? " Your reel is done; use `/reel` for the next one." : "") +
      (res.heldForReview > 0
        ? ` ${reviewPromise(res.heldForReview)} You'll get a DM when it's done.`
        : ""),
    [row(linkButton("My clips", site("/dashboard/clips")))]
  );
}

/** Randomiser campaigns: show the held reel, or claim one (same actions as the website). */
async function cmdReel(campaign: string) {
  const c = await resolveCampaignId(campaign);
  if (!c) return note("Campaign not found. Use `/campaigns` to see the ones you've joined.");
  const page = site(`/dashboard/campaigns/${c.slug}`);
  if (!c.randomiser_enabled) {
    return note(`**${c.name}** doesn't hand out reels. Post your own clips and \`/submit\` them.`, [row(linkButton("Open campaign", page))]);
  }
  const { getMyReel, getReel } = await reels();
  let reel = await call(getMyReel(c.id));
  if (!reel) {
    const claim = await call(getReel(c.id));
    if (!claim.reel) {
      return note(
        claim.why === "posted_all"
          ? `You've posted every reel in **${c.name}** for now. The brand adds more over time, so check back later.`
          : `All reels in **${c.name}** are taken right now. One frees up as soon as someone submits, so try \`/reel\` again in a little while.`,
        [row(linkButton("Open campaign", page))]
      );
    }
    reel = claim.reel;
  }
  const drive = /^https:\/\//i.test(reel.driveUrl) ? reel.driveUrl : null;
  return {
    embeds: [
      embed({
        title: cut(reel.title || "Your reel", 200),
        description:
          `Your reel for **${cut(c.name, 80)}**. It stays yours until you submit it.\n\n` +
          "1. Download the video from the Drive link.\n" +
          "2. Post it on your Instagram and/or YouTube.\n" +
          "3. `/submit` the post links in **one** command (one Instagram and one YouTube link at most).",
      }),
    ],
    components: [row(...(drive ? [linkButton("Open reel", drive)] : []), linkButton("Open campaign", page))],
    flags: EPHEMERAL,
  };
}

async function campaignNames(ids: string[]): Promise<Map<string, string>> {
  const svc = createServiceClient();
  if (!svc || ids.length === 0) return new Map();
  const { data } = await svc.from("campaigns").select("id, name").in("id", Array.from(new Set(ids)));
  return new Map((data ?? []).map((r: any) => [r.id, r.name]));
}

async function cmdClips(uid: string) {
  const { getUserClips } = await db();
  const clips = (await getUserClips(uid))
    .sort((a, b) => (b.submittedAt ?? "").localeCompare(a.submittedAt ?? ""))
    .slice(0, 10);
  if (clips.length === 0) return note("No clips yet. Join a campaign with `/campaigns`, then `/submit` your links.");
  const names = await campaignNames(clips.map((c) => c.campaignId));
  const why = (c: (typeof clips)[number]) => {
    const reason = reviewReason(c.trackingStatus, c.reviewNote);
    return reason ? `\n> ${reason.title}: ${cut(reason.body.replace(/\s+/g, " "), 150)}` : "";
  };
  const lines = clips.map(
    (c) =>
      `${STATUS_LABEL[c.trackingStatus] ?? c.trackingStatus} · [${PLATFORM_LABELS[c.platform] ?? c.platform}](${c.postUrl}) · ${num(
        c.views
      )} views · ${cut(names.get(c.campaignId) ?? "campaign", 40)}${why(c)}`
  );
  return {
    embeds: [embed({ title: "Your latest clips", description: lines.join("\n") })],
    components: [row(linkButton("All clips", site("/dashboard/clips")))],
    flags: EPHEMERAL,
  };
}

/** What a clipper could request now; null when it can't be worked out. */
async function availableToRequest(uid: string): Promise<number | null> {
  const svc = createServiceClient() as any;
  try {
    const { loadOwed } = await import("../payout-owed");
    return (await loadOwed(svc, uid)).total;
  } catch (e) {
    console.error("[discord] owed amount failed:", uid, e);
    return null;
  }
}

async function cmdEarnings(uid: string) {
  const { readUserPayouts, readPayoutMethods } = await db();
  const [payouts, methods, available] = await Promise.all([
    readUserPayouts(uid),
    readPayoutMethods(uid),
    availableToRequest(uid),
  ]);
  const summary = payouts && summarizePayouts(payouts, Date.now());
  const state = { available, requested: summary?.requested ?? null, hasMethod: methods && methods.length > 0 };
  const hint = payoutHint(state);
  const goesTo = methods?.[0];
  const amount = (value: number | null) => (value === null ? "—" : money(value));
  const lines = (payouts ?? []).slice(0, 8).map((p) => {
    const day = `<t:${Math.floor(Date.parse(p.requestedAt) / 1000)}:d>`;
    return `${p.status === "paid" ? "✅" : "⏳"} ${cut(p.campaignName, 40)} · ${day} · **${money(p.amount)}**`;
  });
  return {
    embeds: [
      embed({
        title: "Your earnings",
        fields: [
          { name: "Available to request", value: amount(available), inline: true },
          { name: "Requested, not yet paid", value: amount(state.requested), inline: true },
          { name: "Paid out", value: amount(summary?.paid ?? null), inline: true },
          ...(goesTo ? [{ name: "Payouts go to", value: `${PAYOUT_METHOD_LABELS[goesTo.type]}, ${maskIdentifier(goesTo.address)}` }] : []),
          ...(hint ? [{ name: "Next step", value: hint }] : []),
        ],
        description: !payouts ? "We couldn't load your payouts." : lines.length ? lines.join("\n") : "No payout requests yet.",
        color: COLOR.ok,
        footer: `Minimum request ${money(MIN_PAYOUT_USD)}. Views are checked once a day.`,
      }),
    ],
    components: [
      row(
        ...(payoutStep(state) === "ready" ? [button(`Request payout ${money(available!)}`, `payreq:${goesTo?.id}`, Style.success)] : []),
        linkButton("Payments", site("/dashboard/payments"))
      ),
    ],
    flags: EPHEMERAL,
  };
}

async function cmdAccounts(uid: string) {
  const { getUserSocialAccounts } = await db();
  const accts = await getUserSocialAccounts(uid);
  if (accts.length === 0)
    return note("No social accounts yet. Pages are added here when a clip you `/submit` is approved. For campaigns with a follower minimum, add one with `/accounts connect`.");
  const lines = accts.map(
    (a) =>
      `${a.verified ? "✅" : a.approved ? "👍" : "⏳"} ${PLATFORM_LABELS[a.platform] ?? a.platform} **${a.handle}**${
        a.verified
          ? ` · verified · ${num(a.followerCount)} followers`
          : `${a.approved ? " · approved" : ""}${a.verificationCode ? ` · optional bio code \`${a.verificationCode}\`` : ""}`
      }`
  );
  const pending = accts.filter((a) => !a.verified && a.verificationCode).slice(0, 5);
  return {
    embeds: [embed({ title: "Your social accounts", description: lines.join("\n") })],
    components: pending.length
      ? [row(...pending.map((a) => button(`Verify ${cut(a.handle, 60)}`, `verify:${a.id}`, Style.primary)))]
      : [],
    flags: EPHEMERAL,
  };
}

async function cmdConnect(platform: string, handle: string) {
  // A server whose commands predate this still offers other platforms.
  if (!CONNECTABLE_PLATFORMS.includes(platform as Platform)) {
    const names = CONNECTABLE_PLATFORMS.map((p) => PLATFORM_LABELS[p]).join(" or ");
    return note(`Only ${names} accounts can be connected for now.`);
  }
  const { connectSocialAccount } = await actions();
  const { verificationCode } = await call(connectSocialAccount(platform as Platform, handle));
  const acctId = await findAccountId(platform, handle);
  return note(
    `Add this code to your ${PLATFORM_LABELS[platform as Platform] ?? platform} bio: **\`${verificationCode}\`**\n` +
      (platform === "youtube" ? "Then press Verify." : "Wait ~3 minutes after adding it, then press Verify."),
    acctId ? [row(button("Verify", `verify:${acctId}`, Style.success))] : []
  );
}

async function findAccountId(platform: string, handle: string): Promise<string | null> {
  const { createClient } = await import("../supabase/server");
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data } = await supabase
    .from("social_accounts")
    .select("id")
    .eq("user_id", user?.id ?? "")
    .eq("platform", platform)
    .ilike("handle", ilikeExact(cleanHandle(platform as Platform, handle)))
    .limit(1)
    .maybeSingle();
  return ((data as any)?.id as string) ?? null;
}

async function cmdPayouts(uid: string) {
  const { readPayoutMethods } = await db();
  const methods = await readPayoutMethods(uid);
  if (!methods) return note("We couldn't load your payout methods. Please try again in a minute.");
  if (methods.length === 0) return note("No payout methods yet. Add one with `/payout-method add`.");
  const named = methods.map((m) => ({ id: m.id, name: `${PAYOUT_METHOD_LABELS[m.type] ?? m.type} · ${maskIdentifier(m.address)}` }));
  const opts = named.map((m) => ({ label: cut(m.name, 100), value: m.id }));
  return {
    embeds: [
      embed({
        title: "Payout methods",
        description: named.map((m, i) => `${i === 0 ? "⭐" : "•"} ${m.name}`).join("\n"),
        footer: "⭐ = payouts go here",
      }),
    ],
    components: [select("pay:default", "Make default…", opts), select("pay:remove", "Remove…", opts)],
    flags: EPHEMERAL,
  };
}

async function cmdAddPayout(type: PayoutMethod, identifier: string) {
  const { addPaymentMethod } = await actions();
  await call(addPaymentMethod(type, identifier));
  return note(`✅ ${PAYOUT_METHOD_LABELS[type] ?? type} added. Payouts go to the ⭐ method in \`/payout-method list\`; you can change it there.`);
}

async function cmdNotifications(uid: string) {
  const { createClient } = await import("../supabase/server");
  const { data } = await createClient()
    .from("notifications")
    .select("title, body, is_read, created_at")
    .eq("user_id", uid)
    .order("created_at", { ascending: false })
    .limit(10);
  const rows = (data ?? []) as any[];
  if (rows.length === 0) return note("No notifications yet.");
  return {
    embeds: [
      embed({
        title: "Notifications",
        description: rows
          .map((n) => `${n.is_read ? "" : "🔵 "}**${cut(n.title, 80)}** — ${cut(n.body ?? "", 140)}`)
          .join("\n"),
      }),
    ],
    components: [row(linkButton("Open on Wondeed", site("/dashboard/notifications")))],
    flags: EPHEMERAL,
  };
}

async function cmdProfile(uid: string) {
  const { getProfile } = await db();
  const p = await getProfile(uid);
  if (!p) return note("Profile not found.");
  return {
    embeds: [
      embed({
        title: p.displayName,
        thumbnail: p.avatarUrl || undefined,
        fields: [
          { name: "Status", value: p.status, inline: true },
          { name: "Approved clips", value: num(p.clipsApproved), inline: true },
          { name: "Active days", value: num(p.activeDays), inline: true },
          { name: "Public profile", value: p.publicProfile ? "On" : "Off", inline: true },
        ],
      }),
    ],
    components: [
      row(
        linkButton("Settings", site("/dashboard/settings")),
        ...(p.publicProfile ? [linkButton("Public page", site(`/u/${p.id}`))] : [])
      ),
    ],
    flags: EPHEMERAL,
  };
}

async function cmdLeaderboard() {
  const svc = createServiceClient();
  if (!svc) return { content: "Leaderboard unavailable." };
  const { data } = await svc
    .from("clips")
    .select("user_id, clip_metric_snapshots(views, scanned_at), profiles!clips_user_id_fkey!inner(display_name, public_profile, discord_id)")
    .eq("tracking_status", "tracking")
    .limit(3000);
  const totals = new Map<string, { views: number; name: string }>();
  for (const c of (data ?? []) as any[]) {
    const snaps = (c.clip_metric_snapshots ?? []) as any[];
    const views = snaps.reduce((m, s) => Math.max(m, Number(s.views ?? 0)), 0);
    const prof = c.profiles ?? {};
    const name = prof.public_profile
      ? prof.discord_id
        ? `<@${prof.discord_id}>`
        : cut(prof.display_name ?? "Clipper", 40)
      : "Anonymous clipper";
    const cur = totals.get(c.user_id) ?? { views: 0, name };
    cur.views += views;
    totals.set(c.user_id, cur);
  }
  const top = Array.from(totals.values()).sort((a, b) => b.views - a.views).slice(0, 10);
  const medals = ["🥇", "🥈", "🥉"];
  return {
    embeds: [
      embed({
        title: "🏆 Wondeed leaderboard — tracked views",
        description: top.length
          ? top.map((t, n) => `${medals[n] ?? `**${n + 1}.**`} ${t.name} — ${num(t.views)} views`).join("\n")
          : "No tracked clips yet.",
        footer: "Only clippers with a public profile are named.",
        color: COLOR.info,
      }),
    ],
    allowed_mentions: { parse: [] },
  };
}

// ── Admin ─────────────────────────────────────────────────────

async function cmdAdmin(sub: string) {
  const a = await admin();
  switch (sub) {
    case "clips": {
      const clips = (await a.getAdminClips("pending_review")).slice(0, 5);
      if (clips.length === 0) return note("No clips awaiting review. 🎉");
      return {
        content: "Clips awaiting review (oldest batch first on the website):",
        embeds: clips.map((c) =>
          embed({
            title: `${c.clipperName} · ${c.campaignName}`,
            description: `${c.platform} · ${c.handle || "page not read"} · page ownership ${c.ownerVerified ? "verified" : "not verified"}\n${c.postUrl}`,
            color: COLOR.warn,
          })
        ),
        components: clips.map((c, n) =>
          row(
            button(`#${n + 1} Approve`, `adm:clip:approve:${c.id}`, Style.success),
            button(`#${n + 1} Reject`, `adm:clip:reject:${c.id}`, Style.danger),
            linkButton(`#${n + 1} Open`, c.postUrl)
          )
        ),
        flags: EPHEMERAL,
      };
    }
    case "verifications": {
      const list = (await a.getPendingVerifications()).slice(0, 5);
      if (list.length === 0) return note("No accounts awaiting verification.");
      return {
        embeds: list.map((v) =>
          embed({
            title: `${v.displayName} · ${v.platform} ${v.handle}`,
            description: `Bio code: \`${v.verificationCode}\``,
            color: COLOR.warn,
          })
        ),
        components: list.map((v, n) =>
          row(
            button(`#${n + 1} Approve`, `adm:acct:approve:${v.id}`, Style.success),
            button(`#${n + 1} Reject`, `adm:acct:reject:${v.id}`, Style.danger)
          )
        ),
        flags: EPHEMERAL,
      };
    }
    case "campaigns": {
      const list = (await a.getPendingCampaigns()).slice(0, 5);
      if (list.length === 0) return note("No campaign briefs awaiting approval.");
      return {
        embeds: list.map((c) =>
          embed({
            title: `${c.name} · ${c.brandName}`,
            description: `${money(c.ratePer100k)}/100k · ${c.platforms.join(", ")}${
              c.budgetCap != null ? ` · cap ${money(c.budgetCap)}` : ""
            }`,
            color: COLOR.warn,
          })
        ),
        components: list.map((c, n) =>
          row(
            button(`#${n + 1} Approve`, `adm:camp:approve:${c.id}`, Style.success),
            button(`#${n + 1} Reject`, `adm:camp:reject:${c.id}`, Style.danger)
          )
        ),
        flags: EPHEMERAL,
      };
    }
    case "payouts": {
      const list = (await a.getPendingPayouts()).slice(0, 5);
      if (list.length === 0) return note("No payouts waiting to be marked paid.");
      return {
        embeds: list.map((p) =>
          embed({
            title: `${p.displayName} · ${money(p.amount)}`,
            description: `${p.campaignName} · ${p.period}${p.method ? `\n${p.method}: \`${p.address ?? "—"}\`` : "\nNo payout method on file"}`,
            color: COLOR.info,
          })
        ),
        components: list.map((p, n) => payRow(p.id, `#${n + 1} `)),
        flags: EPHEMERAL,
      };
    }
    case "brand-requests": {
      const list = (await a.getPendingBrandRequests()).slice(0, 5);
      if (list.length === 0) return note("No brand requests pending.");
      return {
        embeds: list.map((r) =>
          embed({
            title: `${r.companyName} · ${r.contactName}`,
            description: `Budget: ${r.budgetRange}${r.website ? `\n${r.website}` : ""}${r.message ? `\n“${cut(r.message, 300)}”` : ""}`,
            color: COLOR.warn,
          })
        ),
        components: list.map((r, n) =>
          row(
            button(`#${n + 1} Approve`, `adm:brq:approve:${r.id}`, Style.success),
            button(`#${n + 1} Reject`, `adm:brq:reject:${r.id}`, Style.danger)
          )
        ),
        flags: EPHEMERAL,
      };
    }
    default: {
      const o = await a.getAdminOverview();
      return {
        embeds: [
          embed({
            title: "Wondeed overview",
            fields: [
              { name: "Clips to review", value: num(o.pendingClipReviews), inline: true },
              { name: "Accounts to verify", value: num(o.pendingVerifications), inline: true },
              { name: "Campaigns to approve", value: num(o.pendingCampaigns), inline: true },
              { name: "Payouts to send", value: `${num(o.pendingPayouts)} · ${money(o.pendingPayoutAmount)}`, inline: true },
              { name: "Live campaigns", value: num(o.liveCampaigns), inline: true },
              { name: "Clippers / brands", value: `${num(o.clippers)} / ${num(o.brands)}`, inline: true },
              { name: "Clips (flagged)", value: `${num(o.clips)} (${num(o.flaggedClips)})`, inline: true },
            ],
          }),
        ],
        components: [row(linkButton("Admin panel", site("/admin")))],
        flags: EPHEMERAL,
      };
    }
  }
}

// ── Brand ─────────────────────────────────────────────────────

async function requireExistingBrand(uid: string) {
  // requireBrand() would turn any account into a brand; from Discord only
  // accounts that are already brands may use brand tools.
  const { getUserRole, getBrand } = await brandDb();
  if ((await getUserRole(uid)) !== "brand") {
    throw new Error("Brand tools are for Wondeed brand accounts. Sign in at wondeed.com/brand/login.");
  }
  const brand = await getBrand(uid);
  if (!brand) throw new Error("Open your brand dashboard on the website once to finish setup.");
  return brand;
}

async function cmdBrand(uid: string, sub: string) {
  const brand = await requireExistingBrand(uid);
  const b = await brandDb();
  if (sub === "campaigns") {
    const list = (await b.getBrandCampaigns(brand.id)).filter((c) => c.status !== "pending").slice(0, 5);
    const pendingCount = (await b.getBrandCampaigns(brand.id)).filter((c) => c.status === "pending").length;
    if (list.length === 0) return note(pendingCount ? "Your campaigns are awaiting approval." : "No campaigns yet.");
    return {
      embeds: list.map((c) =>
        embed({
          title: `${c.name} · ${c.status}`,
          description: `${num(c.totalViews)} views · ${num(c.clipCount)} clips · ${num(c.clipperCount)} clippers · spent ${money(c.spend)}`,
          color: c.status === "active" ? COLOR.ok : COLOR.brand,
        })
      ),
      components: list.map((c) =>
        row(
          c.status === "active"
            ? button(`Pause ${cut(c.name, 60)}`, `brand:pause:${c.id}`, Style.secondary)
            : button(`Resume ${cut(c.name, 60)}`, `brand:resume:${c.id}`, Style.success, c.status !== "paused")
        )
      ),
      flags: EPHEMERAL,
    };
  }
  const [kpis, bal] = await Promise.all([b.getBrandKpis(brand.id), b.getBrandBalance(brand.id)]);
  return {
    embeds: [
      embed({
        title: `${brand.name} — this month`,
        fields: [
          { name: "Active campaigns", value: num(kpis.activeCampaigns), inline: true },
          { name: "Views (MTD)", value: num(kpis.viewsMtd), inline: true },
          { name: "Spend (MTD)", value: money(kpis.spendMtd), inline: true },
          { name: "eCPM", value: money(kpis.avgEcpm), inline: true },
          { name: "Balance", value: money(bal.balance), inline: true },
        ],
      }),
    ],
    components: [row(linkButton("Brand dashboard", site("/brand")))],
    flags: EPHEMERAL,
  };
}

// ── Buttons, selects, modals ──────────────────────────────────

/** Swap the clicked item's button row, keeping the rest of the message. */
function withRow(i: Interaction, replacement: unknown) {
  const cid = i.data?.custom_id ?? "";
  const targetId = cid.split(":").pop() ?? "";
  const rows = (i.message?.components ?? []).map((r: any) => {
    const hit = (r.components ?? []).some((c: any) => typeof c.custom_id === "string" && c.custom_id.endsWith(`:${targetId}`));
    return hit ? replacement : r;
  });
  return { embeds: i.message?.embeds ?? [], components: rows };
}

/** Replace the clicked item's button row with a status, keeping the rest. */
function withStatus(i: Interaction, status: string) {
  const targetId = (i.data?.custom_id ?? "").split(":").pop() ?? "";
  return withRow(i, row(button(cut(status, 80), `done:${targetId}`, Style.secondary, true)));
}

async function runComponent(i: Interaction, du: DiscordUser, cid: string) {
  const parts = cid.split(":");
  const value = i.data?.values?.[0];

  // Clipper components (answered with a new ephemeral reply)
  if (parts[0] === "join") return asLinked(du, (uid) => doJoin(uid, parts[1]));
  if (cid === "joinsel" && value) return asLinked(du, (uid) => doJoin(uid, value));
  if (parts[0] === "verify") {
    return asLinked(du, async (uid) => {
      const { verifySocialAccount } = await actions();
      const r = await call(verifySocialAccount(parts[1]));
      if (r.ok) {
        await syncMemberRoles(uid).catch(() => {});
        return note("✅ Account verified. Its followers now count toward campaign requirements and bonus rates.");
      }
      return note(`${r.waiting ? "⏳" : r.manual ? "🕵️" : "⚠️"} ${r.reason}`, [
        row(button("Try again", `verify:${parts[1]}`, Style.primary)),
      ]);
    });
  }
  if (parts[0] === "payreq") {
    return asLinked(du, async () => {
      const { requestPayout } = await import("../payout-actions");
      const { amount } = await call(requestPayout(parts[1]));
      return note(`✅ You requested **${money(amount)}**. Our team reviews it and sends the money within 24 hours.`);
    });
  }
  if (cid === "pay:default" && value) {
    return asLinked(du, async () => {
      const { setDefaultPaymentMethod } = await actions();
      await call(setDefaultPaymentMethod(value));
      return note("⭐ Default payout method updated.");
    });
  }
  if (cid === "pay:remove" && value) {
    return asLinked(du, async () => {
      const { deletePaymentMethod } = await actions();
      await call(deletePaymentMethod(value));
      return note("Payout method removed.");
    });
  }

  // Brand buttons (update the message in place)
  if (parts[0] === "brand") {
    return asLinked(du, async (uid) => {
      await requireExistingBrand(uid);
      const b = await brandActs();
      if (parts[1] === "pause") await call(b.pauseCampaign(parts[2]));
      else await call(b.resumeCampaign(parts[2]));
      return withStatus(i, parts[1] === "pause" ? "⏸️ Paused" : "▶️ Resumed");
    });
  }

  // Admin buttons + modals (update the review message in place)
  if (parts[0] === "adm" || parts[0] === "admm") {
    return asLinked(du, async () => {
      const a = await admin();
      const [, kind, act, id] = parts;
      const by = du.global_name || du.username;
      if (kind === "clip") {
        await call(a.reviewClip(id, act === "approve" ? "approve" : "reject"));
        return withStatus(i, `${act === "approve" ? "✅ Approved" : "✖️ Rejected"} by ${by}`);
      }
      if (kind === "acct") {
        if (act === "approve") {
          const raw = modalValue(i, "followers").replace(/[,\s_]/g, "");
          const n = Number(raw);
          if (!Number.isFinite(n) || n < 0) throw new Error("Enter the follower count as a number.");
          await call(a.approveAccount(id, n));
          return withStatus(i, `✅ Verified (${num(n)} followers) by ${by}`);
        }
        await call(a.rejectAccount(id));
        return withStatus(i, `✖️ Rejected by ${by}`);
      }
      if (kind === "camp") {
        if (act === "approve") {
          await call(a.approveCampaign(id));
          return withStatus(i, `✅ Live — approved by ${by}`);
        }
        await call(a.rejectCampaign(id, modalValue(i, "reason")));
        return withStatus(i, `✖️ Rejected by ${by}`);
      }
      if (kind === "pay") {
        // Rejecting removes all of the clipper's waiting rows, so it takes two taps.
        if (act === "reject") {
          const confirm = row(
            button("Confirm: reject whole request", `adm:pay:rejectyes:${id}`, Style.danger),
            button("Keep", `adm:pay:keep:${id}`, Style.secondary)
          );
          return {
            ...withRow(i, confirm),
            content:
              "⚠️ Rejecting removes all of this clipper's waiting payout rows. Flag suspicious clips on the website first: views on unflagged clips go back on their balance.",
          };
        }
        if (act === "keep") return { ...withRow(i, payRow(id)), content: "" };
        if (act === "rejectyes") {
          await call(a.rejectPayoutRequest(id));
          return { ...withStatus(i, `✖️ Request rejected by ${by}`), content: "" };
        }
        if (act === "paid") {
          await call(a.markPayoutPaid(id));
          return withStatus(i, `💸 Marked paid by ${by}`);
        }
      }
      if (kind === "brq") {
        if (act === "approve") await call(a.approveBrandRequest(id));
        else await call(a.rejectBrandRequest(id));
        return withStatus(i, `${act === "approve" ? "✅ Approved" : "✖️ Rejected"} by ${by}`);
      }
      throw new Error("Unknown admin action.");
    });
  }

  return note("This button has expired.");
}

function modalValue(i: Interaction, field: string): string {
  for (const r of i.data?.components ?? []) {
    for (const c of r.components ?? []) if (c.custom_id === field) return String(c.value ?? "");
  }
  return "";
}

// ── Autocomplete ──────────────────────────────────────────────

async function autocomplete(i: Interaction, du: DiscordUser) {
  const svc = createServiceClient();
  if (!svc) return [];
  const focused = (i.data?.options ?? []).find((o) => o.focused);
  const q = String(focused?.value ?? "").trim().toLowerCase();
  // "*" because visibility_min_followers (036) may not exist yet.
  let query = svc.from("campaigns").select("*").eq("status", "active").order("created_at", { ascending: false }).limit(100);
  let userId: string | null;
  try {
    userId = await userIdForDiscord(du.id);
  } catch {
    return []; // Autocomplete has nowhere to show an error.
  }
  const command = i.data?.name;
  if (command === "reel") query = query.eq("randomiser_enabled", true);
  if (command === "submit" || command === "reel") {
    // Only campaigns the clipper has joined.
    if (!userId) return [];
    const { data: m } = await svc.from("campaign_members").select("campaign_id").eq("user_id", userId);
    const ids = (m ?? []).map((r: any) => r.campaign_id);
    if (ids.length === 0) return [];
    query = query.in("id", ids);
  }
  const { data } = await query;
  const rows = ((data ?? []) as any[]).map((c) => ({ ...c, visibilityMinFollowers: c.visibility_min_followers }));
  // ponytail: filtered after the limit of 100, so a gated list can come back short.
  const visible = userId ? await dropHidden(svc, userId, rows) : rows;
  return visible
    .filter((c) => !q || String(c.name).toLowerCase().includes(q))
    .slice(0, 25)
    .map((c) => ({ name: cut(c.name, 100), value: c.id }));
}
