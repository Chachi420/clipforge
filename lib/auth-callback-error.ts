/**
 * Where /auth/callback sends someone whose OAuth return failed, with
 * Supabase's reason attached so the page can show it:
 * - failed "Link Discord" (next=/dashboard/settings) → Settings, Discord card
 * - failed connect step (next=/dashboard/connect-discord) → that screen
 * - failed brand sign-in (next=/brand…) → /brand/login
 * - any other failed sign-in → /login
 */
import { CONNECT_PATH, connectPath } from "./discord/connect-gate.ts";

const SETTINGS = "/dashboard/settings";
const MAX_REASON = 200; // Supabase reasons are one short sentence

const clean = (reason: string, fallback: string) =>
  encodeURIComponent(reason.trim().slice(0, MAX_REASON) || fallback);

/** Supabase's link errors (auth v2.199.0, internal/api/identity.go) in plain
 *  English with the next step. Unknown reasons are shown as they are. */
const LINK_ERRORS: [RegExp, string][] = [
  [/already linked to another user/i,
    "This Discord account is already linked to a different Wondeed account. If you used to sign in with Discord, sign out and open wondeed.com/login?discord=1. Otherwise connect a different Discord account."],
  [/code verifier not found|initiated in a different browser/i,
    "The link was finished in a different browser or app than the one it started in. Open Wondeed in your usual browser and try again."],
  [/getting user email from external provider/i,
    "Your Discord account has no email on it. In Discord, open User Settings → My Account, add an email and verify it, then try again."],
  [/access_denied|denied/i, "Discord access wasn't approved. Try again and choose Authorize."],
];

export function explainDiscordLinkError(reason: string): string {
  return LINK_ERRORS.find(([re]) => re.test(reason))?.[1] ?? `Discord link failed: ${reason}`;
}

/** Did this OAuth trip start from a place that links Discord to a signed-in account? */
export function isLinkReturn(next: string): boolean {
  return next.startsWith(SETTINGS) || next.startsWith(CONNECT_PATH);
}

/** Back to where the link was started (`next`), with the reason to show. */
export function linkErrorUrl(reason: string, next = SETTINGS): string {
  const error = clean(reason, "Discord linking failed.");
  if (!next.startsWith(CONNECT_PATH)) return `${SETTINGS}?discord_error=${error}#discord`;
  // Rebuilt without ?start=1, or the screen would send them straight back to Discord.
  const back = new URL(next, "http://local").searchParams.get("next");
  return `${connectPath(back ? { next: back } : {})}${back ? "&" : "?"}discord_error=${error}`;
}

export function failedCallbackPath(params: URLSearchParams, exchangeError?: string | null): string {
  const reason = params.get("error_description") ?? params.get("error") ?? exchangeError ?? "";
  const next = params.get("next") ?? "";
  // `next` alone isn't enough: a Google sign-in can be on its way to the connect screen.
  const viaDiscord = params.get("via") === "discord";
  if (viaDiscord && isLinkReturn(next)) return linkErrorUrl(reason, next);
  const login = next.startsWith("/brand") ? "/brand/login" : "/login";
  const keepButton = viaDiscord && login === "/login" ? "discord=1&" : "";
  return `${login}?${keepButton}auth_error=${clean(reason, "Sign-in failed. Please try again.")}`;
}
