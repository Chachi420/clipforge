/**
 * Minimal Discord REST client (bot token). No discord.js: the bot runs as
 * HTTP interactions on Vercel, so all we need is fetch.
 */
import { discord } from "./config";

const API = "https://discord.com/api/v10";

export class DiscordApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function discordApi<T = any>(
  method: string,
  path: string,
  body?: unknown,
  opts: { auth?: boolean; reason?: string } = {}
): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (opts.auth !== false) headers.Authorization = `Bot ${discord.botToken}`;
  if (opts.reason) headers["X-Audit-Log-Reason"] = encodeURIComponent(opts.reason);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetch(`${API}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: ctrl.signal,
      });
      if (res.status === 429 && attempt < 2) {
        const j = await res.json().catch(() => ({}));
        const wait = Math.min(3000, Math.ceil(Number(j.retry_after ?? 1) * 1000));
        await new Promise((r) => setTimeout(r, wait));
        continue;
      }
      if (res.status === 204) return undefined as T;
      const text = await res.text();
      if (!res.ok) throw new DiscordApiError(res.status, `Discord ${method} ${path} → ${res.status}: ${text.slice(0, 300)}`);
      return (text ? JSON.parse(text) : undefined) as T;
    }
    throw new DiscordApiError(429, "Discord rate limit");
  } finally {
    clearTimeout(t);
  }
}

/** Which Discord account a user's OAuth access token belongs to. Throws if Discord won't say. */
export async function getTokenUserId(accessToken: string): Promise<string> {
  const res = await fetch(`${API}/users/@me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new DiscordApiError(res.status, `Discord GET /users/@me → ${res.status}`);
  return String((await res.json()).id ?? "");
}

// ── Messages ──────────────────────────────────────────────────

export type MessagePayload = {
  content?: string;
  embeds?: any[];
  components?: any[];
  flags?: number;
  allowed_mentions?: { parse: string[] };
};

const NO_PINGS = { parse: [] as string[] };

export function sendChannelMessage(channelId: string, msg: MessagePayload) {
  return discordApi("POST", `/channels/${channelId}/messages`, { allowed_mentions: NO_PINGS, ...msg });
}

export async function sendDM(discordUserId: string, msg: MessagePayload) {
  const dm = await discordApi<{ id: string }>("POST", "/users/@me/channels", { recipient_id: discordUserId });
  return sendChannelMessage(dm.id, msg);
}

/** Edit the deferred reply of an interaction (interaction token, no bot auth). */
export function editOriginal(interactionToken: string, msg: MessagePayload) {
  // Visibility (ephemeral) is fixed by the deferral; flags can't change on edit.
  const { flags: _flags, ...rest } = msg;
  return discordApi(
    "PATCH",
    `/webhooks/${discord.appId}/${interactionToken}/messages/@original`,
    { allowed_mentions: NO_PINGS, embeds: [], components: [], ...rest },
    { auth: false }
  );
}

export function followUp(interactionToken: string, msg: MessagePayload) {
  return discordApi(
    "POST",
    `/webhooks/${discord.appId}/${interactionToken}`,
    { allowed_mentions: NO_PINGS, ...msg },
    { auth: false }
  );
}

// ── Guild members & roles ─────────────────────────────────────

/** Returns the guild member, or null when the user isn't in the server. */
export async function getGuildMember(discordUserId: string): Promise<{ roles: string[] } | null> {
  try {
    return await discordApi("GET", `/guilds/${discord.guildId}/members/${discordUserId}`);
  } catch (e) {
    if (e instanceof DiscordApiError && e.status === 404) return null;
    throw e;
  }
}

/** Adds a user to the server using their OAuth token (guilds.join scope).
 *  Returns true when they are now a member (new or already). */
export async function addGuildMember(
  discordUserId: string,
  userAccessToken: string,
  roles: string[]
): Promise<boolean> {
  await discordApi("PUT", `/guilds/${discord.guildId}/members/${discordUserId}`, {
    access_token: userAccessToken,
    roles: roles.filter(Boolean),
  });
  return true;
}

export async function addRole(discordUserId: string, roleId: string) {
  if (!roleId) return;
  await discordApi("PUT", `/guilds/${discord.guildId}/members/${discordUserId}/roles/${roleId}`, undefined, {
    reason: "Wondeed account sync",
  });
}

export async function removeRole(discordUserId: string, roleId: string) {
  if (!roleId) return;
  await discordApi("DELETE", `/guilds/${discord.guildId}/members/${discordUserId}/roles/${roleId}`, undefined, {
    reason: "Wondeed account sync",
  });
}
