/**
 * Website ⇄ Discord account link.
 *
 * - syncDiscordIdentity: after a Discord sign-in or "Link Discord", copy the
 *   Discord identity onto profiles, add the clipper to the server
 *   (guilds.join) and give them their roles.
 * - ensureCanPost: the posting gate. A clipper must have Discord linked AND
 *   be in the Wondeed server; membership is re-checked live against Discord
 *   so leaving the server closes the gate.
 * - syncMemberRoles: Discord roles follow the website (Clipper / Verified /
 *   Brand).
 *
 * All profile writes use the service role: discord_* columns are locked to
 * users by migration 023.
 */
import { createServiceClient } from "../supabase/service";
import { discord, discordEnabled } from "./config";
import { addGuildMember, addRole, getGuildMember, getTokenUserId, removeRole } from "./rest";

type IdentityLike = {
  provider: string;
  id?: string;
  identity_data?: Record<string, any> | null;
};
type UserLike = { id: string; email?: string | null; identities?: IdentityLike[] | null };

export type DiscordIdentity = {
  id: string;
  username: string;
  avatarUrl: string | null;
  /** Lower-cased, and only when Discord says it is verified. */
  verifiedEmail: string | null;
};

/** Discord account attached to a Supabase user, if any. */
export function discordIdentityOf(user: UserLike): DiscordIdentity | null {
  const ident = (user.identities ?? []).find((i) => i.provider === "discord");
  if (!ident) return null;
  const d = ident.identity_data ?? {};
  const id = String(d.provider_id ?? d.sub ?? ident.id ?? "");
  if (!/^\d{5,25}$/.test(id)) return null;
  const username = String(
    d.custom_claims?.global_name ?? d.full_name ?? d.name ?? d.user_name ?? "discord user"
  );
  const verifiedEmail = d.email_verified === true && typeof d.email === "string" ? d.email.toLowerCase() : null;
  return { id, username, avatarUrl: (d.avatar_url as string) ?? null, verifiedEmail };
}

const LINK_NOT_SAVED =
  "We couldn't save your Discord link. Please sign out, sign in again, and check Settings.";
export const DISCORD_TAKEN =
  "That Discord is on another Wondeed account. If you used to sign in with Discord, sign out and open wondeed.com/login?discord=1. Otherwise connect a different Discord.";
export const DISCORD_UNPROVEN =
  "We couldn't confirm that Discord belongs to this Wondeed account, so it wasn't connected. Sign in with Google, then press Connect Discord.";

/** What this OAuth callback can vouch for. */
export type DiscordProof = {
  /** The Discord access token, when this trip went through Discord. */
  providerToken: string | null | undefined;
  /** Who this browser was signed in as before the code was exchanged. */
  signedInBefore: string | null;
};

/**
 * Called from /auth/callback. Never throws — login must not fail because
 * Discord is slow. Returns a message for the user when the link can't be
 * stored, else null.
 *
 * A Discord on the profile can operate the account through the bot, and an
 * identity on the auth user does not prove who put it there. So a Discord is
 * only attached when its own token from this trip says it is theirs AND this
 * browser was already this user, or the account's email is that Discord's
 * verified email.
 */
export async function syncDiscordIdentity(
  user: UserLike,
  { providerToken, signedInBefore }: DiscordProof,
  intent: "clipper" | "brand"
): Promise<string | null> {
  const ident = discordIdentityOf(user);
  if (!ident) return null;
  const svc = createServiceClient();
  if (!svc) return null;
  try {
    const { data: existing, error: readError } = await svc
      .from("profiles")
      .select("discord_id, discord_linked_at")
      .eq("id", user.id)
      .maybeSingle();
    if (readError) throw new Error(readError.message);

    if ((existing as any)?.discord_id !== ident.id) {
      // A Google sign-in says nothing about a Discord identity on the user.
      if (!providerToken) return null;
      const sameEmail = Boolean(ident.verifiedEmail) && ident.verifiedEmail === user.email?.toLowerCase();
      if (signedInBefore !== user.id && !sameEmail) return DISCORD_UNPROVEN;
      if ((await getTokenUserId(providerToken)) !== ident.id) return DISCORD_UNPROVEN;
    }

    // Discord account already linked to a different Wondeed account?
    const { data: other } = await svc
      .from("profiles")
      .select("id")
      .eq("discord_id", ident.id)
      .neq("id", user.id)
      .maybeSingle();
    if (other) {
      console.warn("[discord] identity already linked to another profile", ident.id);
      return DISCORD_TAKEN;
    }

    let inGuild = false;
    if (discordEnabled()) {
      // Clippers are added to the server automatically. Brands aren't
      // auto-joined: their Discord setup is decided separately.
      if (intent === "clipper" && providerToken) {
        try {
          inGuild = await addGuildMember(ident.id, providerToken, [discord.roles.clipper]);
        } catch (e) {
          console.warn("[discord] auto-join failed:", (e as Error).message);
        }
      }
      if (!inGuild) inGuild = Boolean(await getGuildMember(ident.id).catch(() => null));
    }

    const { error: saveError } = await svc
      .from("profiles")
      .update({
        discord_id: ident.id,
        discord_username: ident.username,
        discord_avatar_url: ident.avatarUrl,
        discord_in_guild: inGuild,
        discord_linked_at: (existing as any)?.discord_linked_at ?? new Date().toISOString(),
      })
      .eq("id", user.id);

    if (saveError) throw new Error(saveError.message);

    if (inGuild) await syncMemberRoles(user.id).catch(() => {});
  } catch (e) {
    console.error("[discord] syncDiscordIdentity failed:", (e as Error).message);
    return LINK_NOT_SAVED;
  }
  return null;
}

export type DiscordStatus = {
  linked: boolean;
  inGuild: boolean;
  username: string | null;
};

/** Re-check server membership live and store it. */
export async function refreshGuildMembership(userId: string): Promise<DiscordStatus> {
  const svc = createServiceClient();
  if (!svc) return { linked: false, inGuild: false, username: null };
  const { data: p } = await svc
    .from("profiles")
    .select("discord_id, discord_username, discord_in_guild")
    .eq("id", userId)
    .maybeSingle();
  const discordId = (p as any)?.discord_id as string | null;
  if (!discordId) return { linked: false, inGuild: false, username: null };
  let inGuild = Boolean((p as any)?.discord_in_guild);
  if (discordEnabled()) {
    try {
      inGuild = Boolean(await getGuildMember(discordId));
    } catch {
      /* Discord unreachable: keep the stored value */
    }
    if (inGuild !== Boolean((p as any)?.discord_in_guild)) {
      await svc.from("profiles").update({ discord_in_guild: inGuild }).eq("id", userId);
      if (inGuild) await syncMemberRoles(userId).catch(() => {});
    }
  }
  return { linked: true, inGuild, username: (p as any)?.discord_username ?? null };
}

/** Posting gate. Throws a clear message when the clipper can't post yet. */
export async function ensureCanPost(userId: string): Promise<void> {
  const s = await refreshGuildMembership(userId);
  if (!s.linked) {
    throw new Error(
      "Link your Discord account before posting clips: Settings → Discord → Link Discord."
    );
  }
  if (!s.inGuild) {
    throw new Error(
      "Join the Wondeed Discord server before posting clips: Settings → Discord → Join server."
    );
  }
}

/** Make the member's Discord roles match their Wondeed account. */
export async function syncMemberRoles(userId: string): Promise<void> {
  if (!discordEnabled()) return;
  const svc = createServiceClient();
  if (!svc) return;
  const { data: p } = await svc
    .from("profiles")
    .select("discord_id, role")
    .eq("id", userId)
    .maybeSingle();
  const discordId = (p as any)?.discord_id as string | null;
  if (!discordId) return;
  const member = await getGuildMember(discordId);
  if (!member) return;
  const isBrand = (p as any)?.role === "brand";
  const { count } = await svc
    .from("social_accounts")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("verified", true);
  const want: Record<string, boolean> = {
    [discord.roles.clipper]: !isBrand,
    [discord.roles.verified]: !isBrand && (count ?? 0) > 0,
    [discord.roles.brand]: isBrand,
  };
  for (const [roleId, on] of Object.entries(want)) {
    if (!roleId) continue;
    const has = member.roles.includes(roleId);
    if (on && !has) await addRole(discordId, roleId);
    if (!on && has) await removeRole(discordId, roleId);
  }
}

/** Wondeed user id for a Discord user, or null when not linked. Throws when it
 *  can't tell: a failed read must not read as "not connected". */
export async function userIdForDiscord(discordUserId: string): Promise<string | null> {
  const unreachable = "We couldn't reach Wondeed. Please try again in a minute.";
  const svc = createServiceClient();
  if (!svc) throw new Error(unreachable);
  const { data, error } = await svc
    .from("profiles")
    .select("id")
    .eq("discord_id", discordUserId)
    .maybeSingle();
  if (error) {
    console.error("[discord] linked lookup failed:", error.message);
    throw new Error(unreachable);
  }
  return ((data as any)?.id as string) ?? null;
}
