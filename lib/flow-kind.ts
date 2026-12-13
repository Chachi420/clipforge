/**
 * Whose problem is a failed flow? "user" = the person has to change something
 * (wrong link, old post). "system" = our side (bad secret, Apify down, database
 * error): these raise an alert. Pure module, so the rules are unit tested.
 */
export type Flow =
  | "sign_in"
  | "discord_link"
  | "join"
  | "upload"
  | "connect_account"
  | "verify_account"
  | "payout_request"
  | "apify"
  | "discord_bot"
  | "cron_scan"
  | "cron_limits"
  | "page_error";

export type Kind = "ok" | "user" | "system";

const MAX_REASON = 300;

/** Sign-in failures are ours unless the person cancelled or mixed up accounts. */
const AUTH_USER = /access_denied|denied|already linked|code verifier|different browser|cancel/i;

/** Crashes caused by an old tab after a deploy, or by a dropped connection. */
const STALE_PAGE = /ChunkLoadError|Loading (CSS )?chunk|Failed to find Server Action|Failed to fetch|Load failed/i;

/** In the other flows our own messages to the user say what to change. These
 *  say it is on our side, or are raw database / runtime errors. */
const SYSTEM = new RegExp(
  [
    "please try again", "on our side", "unavailable", "not configured", "something went wrong",
    "fetch failed", "timed? ?out", "timeout", "aborted", "unexpected",
    "violates", "duplicate key", "does not exist", "schema cache", "permission denied", "invalid input syntax",
    "JWT", "cannot read prop", "is not a function", "is not defined",
  ].join("|"),
  "i"
);

export function classify(flow: Flow, reason: string): Exclude<Kind, "ok"> {
  if (flow === "sign_in" || flow === "discord_link") return AUTH_USER.test(reason) ? "user" : "system";
  if (flow === "page_error") return STALE_PAGE.test(reason) ? "user" : "system";
  if (flow === "apify" || flow === "discord_bot" || flow === "cron_scan" || flow === "cron_limits") return "system";
  return SYSTEM.test(reason) ? "system" : "user";
}

/** Safe to store: no email addresses, one line, bounded. */
export function cleanReason(reason: string): string {
  return reason
    .replace(/[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}/gi, "[email]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_REASON);
}
