/**
 * Where /auth/callback sends someone whose OAuth return failed, with
 * Supabase's reason attached so the page can show it:
 * - failed "Link Discord" (next=/dashboard/settings) → Settings, Discord card
 * - failed brand sign-in (next=/brand…) → /brand/login
 * - any other failed sign-in → /login
 */
const SETTINGS = "/dashboard/settings";
const MAX_REASON = 200; // Supabase reasons are one short sentence

const clean = (reason: string, fallback: string) =>
  encodeURIComponent(reason.trim().slice(0, MAX_REASON) || fallback);

/** Supabase's link errors (auth v2.199.0, internal/api/identity.go) in plain
 *  English with the next step. Unknown reasons are shown as they are. */
const LINK_ERRORS: [RegExp, string][] = [
  [/already linked to another user/i,
    "This Discord account is already linked to a different Wondeed account. Sign in with Discord to use that account, or link a different Discord account here."],
  [/code verifier not found|initiated in a different browser/i,
    "The link was finished in a different browser or app than the one it started in. Open Wondeed in your usual browser and press Link Discord again."],
  [/access_denied|denied/i, "Discord access wasn't approved. Press Link Discord and choose Authorize."],
];

export function explainDiscordLinkError(reason: string): string {
  return LINK_ERRORS.find(([re]) => re.test(reason))?.[1] ?? `Discord link failed: ${reason}`;
}

export function linkErrorUrl(reason: string): string {
  return `${SETTINGS}?discord_error=${clean(reason, "Discord linking failed.")}#discord`;
}

export function failedCallbackPath(params: URLSearchParams, exchangeError?: string | null): string {
  const reason = params.get("error_description") ?? params.get("error") ?? exchangeError ?? "";
  const next = params.get("next") ?? "";
  if (next.startsWith(SETTINGS)) return linkErrorUrl(reason);
  const login = next.startsWith("/brand") ? "/brand/login" : "/login";
  return `${login}?auth_error=${clean(reason, "Sign-in failed. Please try again.")}`;
}
