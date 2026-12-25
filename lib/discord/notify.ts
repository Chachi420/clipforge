/**
 * Website → Discord. Everything here is best-effort and never throws: a
 * Discord outage must never break a website action.
 *
 * - notifyDiscordUser: every Wondeed notification is also DM'd to the user.
 * - adminReview*: items needing review are posted to the private
 *   #admin-review channel with Approve / Reject buttons.
 * - announceCampaign / announceClipApproved: public channel posts.
 */
import { postPlatforms } from "../reel-types";
import { waitUntil } from "@vercel/functions";
import { createServiceClient } from "../supabase/service";
import type { ClipNotifyItem } from "../admin-email";
import { discord, discordEnabled } from "./config";
import { sendChannelMessage, sendDM, type MessagePayload } from "./rest";
import { button, COLOR, cut, embed, linkButton, money, payRow, row, site, Style } from "./ui";

function later(p: Promise<unknown>) {
  const safe = p.catch((e) => console.warn("[discord]", (e as Error).message));
  try {
    waitUntil(safe);
  } catch {
    /* not on Vercel: the promise still runs */
  }
}

function postAdmin(msg: MessagePayload) {
  if (!discordEnabled() || !discord.channels.adminReview) return;
  later(sendChannelMessage(discord.channels.adminReview, msg));
}

// ── DMs ───────────────────────────────────────────────────────

const ROLE_AFFECTING = new Set(["account_verified", "account_rejected", "brand_approved"]);

export function notifyDiscordUser(userId: string, type: string, title: string, body: string) {
  if (!discordEnabled()) return;
  later(
    (async () => {
      const svc = createServiceClient();
      if (!svc) return;
      const { data } = await svc.from("profiles").select("discord_id").eq("id", userId).maybeSingle();
      const discordId = (data as any)?.discord_id as string | null;
      if (!discordId) return;
      const color = /reject|not approved|suspend|paused/i.test(`${type} ${title}`)
        ? COLOR.bad
        : /approved|verified|paid|settled|live/i.test(`${type} ${title}`)
          ? COLOR.ok
          : COLOR.brand;
      await sendDM(discordId, {
        embeds: [embed({ title, description: body, color, footer: "Wondeed" })],
        components: [row(linkButton("Open notifications", site("/dashboard/notifications")))],
      }).catch(() => {
        /* user has DMs closed — the website notification still exists */
      });
      if (ROLE_AFFECTING.has(type)) {
        const { syncMemberRoles } = await import("./link");
        await syncMemberRoles(userId);
      }
    })()
  );
}

// ── Admin review queue ────────────────────────────────────────

export function adminReviewClips(
  clips: ClipNotifyItem[]
) {
  for (const c of clips.slice(0, 10)) {
    postAdmin({
      embeds: [
        embed({
          title: `Clip to review · ${c.campaignName}`,
          description: c.url,
          fields: [
            { name: "Clipper", value: c.clipperName, inline: true },
            { name: "Platform", value: c.platform, inline: true },
            { name: "Account", value: c.handle || "unknown (manual check)", inline: true },
            { name: "Page ownership", value: c.ownerVerified ? "Verified" : "Not verified, check before approving", inline: true },
          ],
          color: COLOR.warn,
        }),
      ],
      components: [
        row(
          button("Approve", `adm:clip:approve:${c.id}`, Style.success),
          button("Reject", `adm:clip:reject:${c.id}`, Style.danger),
          linkButton("Open post", c.url)
        ),
      ],
    });
  }
  if (clips.length > 10) {
    postAdmin({ content: `…and ${clips.length - 10} more. Use \`/admin clips\` to see the full queue.` });
  }
}

export function adminReviewAccount(a: { id: string; platform: string; handle: string; code: string; clipperName: string }) {
  postAdmin({
    embeds: [
      embed({
        title: "Social account to verify",
        description: `**${a.clipperName}** connected **${a.platform}** as **${a.handle}**.\nBio code: \`${a.code}\``,
        color: COLOR.warn,
      }),
    ],
    components: [
      row(
        button("Approve", `adm:acct:approve:${a.id}`, Style.success),
        button("Reject", `adm:acct:reject:${a.id}`, Style.danger)
      ),
    ],
  });
}

export function adminReviewCampaign(c: {
  id: string;
  name: string;
  brandName: string;
  ratePer100k: number;
  platforms: string[];
  budgetCap: number | null;
  brandBalance: number | null;
}) {
  postAdmin({
    embeds: [
      embed({
        title: `Campaign awaiting approval: ${c.name}`,
        fields: [
          { name: "Brand", value: c.brandName, inline: true },
          { name: "Rate", value: `${money(c.ratePer100k)} / 100k`, inline: true },
          { name: "Budget cap", value: c.budgetCap != null ? money(c.budgetCap) : "none", inline: true },
          { name: "Brand balance", value: c.brandBalance != null ? money(c.brandBalance) : "unknown", inline: true },
          { name: "Platforms", value: c.platforms.join(", ") || "—", inline: true },
        ],
        color: COLOR.warn,
      }),
    ],
    components: [
      row(
        button("Approve", `adm:camp:approve:${c.id}`, Style.success),
        button("Reject", `adm:camp:reject:${c.id}`, Style.danger)
      ),
    ],
  });
}

export function adminReviewBrandRequest(r: { id: string; company: string; contact: string; budget: string; website: string | null }) {
  postAdmin({
    embeds: [
      embed({
        title: `Brand request: ${r.company}`,
        fields: [
          { name: "Contact", value: r.contact, inline: true },
          { name: "Budget", value: r.budget, inline: true },
          { name: "Website", value: r.website ?? "—", inline: true },
        ],
        color: COLOR.warn,
      }),
    ],
    components: [
      row(
        button("Approve", `adm:brq:approve:${r.id}`, Style.success),
        button("Reject", `adm:brq:reject:${r.id}`, Style.danger)
      ),
    ],
  });
}

export function adminInfo(title: string, description: string) {
  postAdmin({ embeds: [embed({ title, description, color: COLOR.info })] });
}

export function adminPayoutsReady(input: {
  cycleLabel: string;
  campaignName: string;
  payouts: { id: string; clipperName: string; amount: number; method: string | null; address: string | null }[];
}) {
  for (const p of input.payouts.slice(0, 15)) {
    postAdmin({
      embeds: [
        embed({
          title: `Payout ready · ${input.campaignName} · ${input.cycleLabel}`,
          description: `**${p.clipperName}** — **${money(p.amount)}**${p.method ? ` via ${p.method}` : ""}${
            p.address ? `\nPay to: \`${p.address}\`` : ""
          }`,
          color: COLOR.info,
        }),
      ],
      components: [payRow(p.id)],
    });
  }
}

// ── Public announcements ──────────────────────────────────────

export function announceCampaign(campaignId: string) {
  if (!discordEnabled() || !discord.channels.campaigns) return;
  later(
    (async () => {
      const svc = createServiceClient();
      if (!svc) return;
      const { data: c } = await svc
        .from("campaigns")
        .select("id, slug, name, category, rate_per_100k, platforms, status, budget_cap, eligibility_type, icon_url, randomiser_enabled")
        .eq("id", campaignId)
        .maybeSingle();
      if (!c || (c as any).status !== "active") return;
      const cc = c as any;
      await sendChannelMessage(discord.channels.campaigns, {
        content: "🚀 **New campaign is live!**",
        embeds: [
          embed({
            title: cc.name,
            url: site(`/dashboard/campaigns/${cc.slug}`),
            thumbnail: cc.icon_url || undefined,
            fields: [
              { name: "Pays", value: `${money(cc.rate_per_100k)} per 100k views`, inline: true },
              { name: "Platforms", value: postPlatforms({ platforms: cc.platforms ?? [], randomiserEnabled: cc.randomiser_enabled }).join(", ") || "—", inline: true },
              { name: "Category", value: cc.category || "—", inline: true },
              ...(cc.budget_cap ? [{ name: "Budget", value: money(cc.budget_cap), inline: true }] : []),
            ],
            color: COLOR.ok,
          }),
        ],
        components: [
          row(
            button("Join campaign", `join:${cc.id}`, Style.success),
            linkButton("View on Wondeed", site(`/dashboard/campaigns/${cc.slug}`))
          ),
        ],
      });
    })()
  );
}

export function announceClipApproved(clipId: string) {
  if (!discordEnabled() || !discord.channels.clipFeed) return;
  later(
    (async () => {
      const svc = createServiceClient();
      if (!svc) return;
      const { data } = await svc
        .from("clips")
        .select("post_url, platform, campaigns(name), profiles!clips_user_id_fkey(display_name, public_profile, discord_id)")
        .eq("id", clipId)
        .maybeSingle();
      if (!data) return;
      const d = data as any;
      const prof = d.profiles ?? {};
      // Only name clippers who chose a public profile.
      const who = prof.public_profile
        ? prof.discord_id
          ? `<@${prof.discord_id}>`
          : cut(prof.display_name ?? "A clipper", 80)
        : "A Wondeed clipper";
      await sendChannelMessage(discord.channels.clipFeed, {
        content: `🎬 ${who} just got a clip approved for **${cut(d.campaigns?.name ?? "a campaign", 100)}**\n${d.post_url}`,
      });
    })()
  );
}


