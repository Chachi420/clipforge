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
