/**
 * The "Connect your Discord" step: its URL, who is sent to it and where they go
 * after. It only nudges, and only on full page loads (layouts don't re-run on
 * client navigation). Posting is enforced by ensureCanPost in ./link.
 */
export const CONNECT_PATH = "/dashboard/connect-discord";

/** Set by "Skip for now". */
export const SKIP_COOKIE = "wd_discord_later";
export const SKIP_SECONDS = 7 * 24 * 60 * 60;

/** Settings has its own Link Discord and shows link errors. */
const NEVER_GATED = [CONNECT_PATH, "/dashboard/settings"];

const isUnder = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/** A link to the screen. `start` opens Discord without waiting for a tap. */
export function connectPath(options: { next?: string; start?: boolean } = {}): string {
  const params = new URLSearchParams();
  if (options.start) params.set("start", "1");
  if (options.next) params.set("next", options.next);
  const query = params.toString();
  return query ? `${CONNECT_PATH}?${query}` : CONNECT_PATH;
}

/** Where to send this visitor, or null to show the page they asked for. */
export function connectRedirect(visitor: {
  /** Null when the profile couldn't be read: never nag on a failed read. */
  role: string | null;
  linked: boolean;
  skipped: boolean;
  pathname: string | null;
  search: string;
}): string | null {
  const { role, linked, skipped, pathname, search } = visitor;
  if (role !== "clipper" || linked || skipped || !pathname) return null;
  if (!isUnder(pathname, "/dashboard")) return null;
  if (NEVER_GATED.some((base) => isUnder(pathname, base))) return null;
  return connectPath({ next: pathname + search });
}

/**
 * An untrusted ?next= as a dashboard path, or "/dashboard". Checked after
 * normalising, because "/dashboard/..//evil.test" starts with "/dashboard".
 */
export function dashboardPath(next: string | null | undefined): string {
  if (!next?.startsWith("/")) return "/dashboard";
  const url = new URL(next, "http://local");
  const ok = url.origin === "http://local" && isUnder(url.pathname, "/dashboard") && !url.pathname.includes("//");
  return ok ? url.pathname + url.search : "/dashboard";
}

/** The dashboard page to open once they connect or skip. */
export function afterConnect(next: string | null | undefined): string {
  const path = dashboardPath(next);
  return path.startsWith(CONNECT_PATH) ? "/dashboard" : path;
}
