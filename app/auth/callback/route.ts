import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { exchangeCodeForSession, getSessionUser } from "@/lib/auth";
import { DISCORD_TAKEN, syncDiscordIdentity } from "@/lib/discord/link";
import { failedCallbackPath, linkErrorUrl } from "@/lib/auth-callback-error";
import { later, recordFlow } from "@/lib/flow-log";

const SYNC_WAIT_MS = 6000;
const SYNC_SLOW = "Discord took too long to answer; the link is finishing in the background";

/** After OAuth, send brand logins to /brand (via ?next=) and everyone else to /dashboard. */
export async function GET(request: Request) {
  const startedAt = Date.now();
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next");
  const safeNext =
    next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
  const viaDiscord = searchParams.get("via") === "discord";
  const isLink = viaDiscord && safeNext.startsWith("/dashboard/settings");
  const flow = isLink ? "discord_link" : "sign_in";
  const detail = viaDiscord ? "discord" : "google";
  // Set by our own sign-in buttons before leaving for the provider. Read now:
  // the exchange below deletes it.
  const startedHere = cookies().getAll().some((c) => c.name.endsWith("-code-verifier"));

  let exchangeError: string | null = null;
  if (code) {
    const { error, session } = await exchangeCodeForSession(code);
    if (!error) {
      const userId = session?.user.id ?? null;
      // Discord sign-in or "Link Discord": store the link, auto-join clippers
      // to the Wondeed server and sync their roles. Best-effort, bounded so a
      // slow Discord API never blocks the login.
      let problem: string | null = null;
      if (session?.user) {
        const sync = syncDiscordIdentity(
          session.user,
          // Only a Discord login carries a Discord token. Never hand another
          // provider's token (e.g. Google's) to Discord.
          viaDiscord ? session.provider_token : null,
          safeNext.startsWith("/brand") ? "brand" : "clipper"
        );
        // Past the wait, let it finish after the redirect instead of being cut off.
        later(sync);
        problem = await Promise.race([
          sync,
          new Promise<string>((r) => setTimeout(() => r(SYNC_SLOW), SYNC_WAIT_MS)),
        ]);
      }
      recordFlow({
        flow: problem ? "discord_link" : flow,
        error: problem,
        kind: problem === DISCORD_TAKEN ? "user" : undefined,
        detail,
        userId,
        ms: Date.now() - startedAt,
      });
      // The login itself worked: only a link attempt (or a taken Discord, which
      // needs the person to act) stops at Settings with the reason.
      if (problem && problem !== SYNC_SLOW && (isLink || problem === DISCORD_TAKEN)) {
        return NextResponse.redirect(`${origin}${linkErrorUrl(problem)}`);
      }
      return NextResponse.redirect(`${origin}${safeNext}`);
    }
    exchangeError = error.message;
  }
  // No code, or the exchange failed: Supabase put the reason in the query
  // (e.g. a failed Link Discord). Show it instead of dropping it.
  const reason = searchParams.get("error_description") ?? searchParams.get("error") ?? exchangeError;
  if (reason) {
    recordFlow({
      flow,
      error: reason,
      // This URL is public: a failure nobody started here must not raise an alert.
      kind: startedHere ? undefined : "user",
      detail,
      // Linking happens while signed in, so we know who needs help.
      userId: isLink ? (await getSessionUser())?.id : null,
      ms: Date.now() - startedAt,
    });
  }
  return NextResponse.redirect(`${origin}${failedCallbackPath(searchParams, exchangeError)}`);
}
