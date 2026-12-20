import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { exchangeCodeForSession, getSessionUser, sessionUserIdFromCookie, signOut } from "@/lib/auth";
import { DISCORD_TAKEN, DISCORD_UNPROVEN, syncDiscordIdentity } from "@/lib/discord/link";
import { failedCallbackPath, isLinkReturn, linkErrorUrl } from "@/lib/auth-callback-error";
import { later, recordFlow } from "@/lib/flow-log";
import { SOURCE_COOKIE, cleanSource } from "@/lib/funnel";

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
  const isLink = viaDiscord && isLinkReturn(safeNext);
  const flow = isLink ? "discord_link" : "sign_in";
  const detail = viaDiscord ? "discord" : "google";
  // Set by our own sign-in buttons before leaving for the provider. Read now:
  // the exchange below deletes it.
  const startedHere = cookies().getAll().some((c) => c.name.endsWith("-code-verifier"));

  // Also read before the exchange, which replaces the session.
  const signedInBefore = code && viaDiscord ? await sessionUserIdFromCookie() : null;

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
          { providerToken: viaDiscord ? session.provider_token : null, signedInBefore },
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
        kind: problem === DISCORD_TAKEN || problem === DISCORD_UNPROVEN ? "user" : undefined,
        // A successful sign-in carries where the person first came from, for /admin/funnel.
        detail: problem ? detail : withSource(detail),
        userId,
        ms: Date.now() - startedAt,
      });
      // A Discord sign-in that landed in an account we can't tie to that
      // Discord: don't leave this browser signed in to it.
      if (problem === DISCORD_UNPROVEN && signedInBefore !== userId) {
        await signOut();
        return NextResponse.redirect(`${origin}/login?auth_error=${encodeURIComponent(problem)}`);
      }
      // The login itself worked: only a link attempt (or a taken Discord, which
      // needs the person to act) stops at Settings with the reason.
      if (problem && problem !== SYNC_SLOW && (isLink || problem === DISCORD_TAKEN)) {
        return NextResponse.redirect(`${origin}${linkErrorUrl(problem, safeNext)}`);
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

/** "google from instagram": the provider, plus the first-touch source when we have one. */
function withSource(detail: string): string {
  const source = cleanSource(cookies().get(SOURCE_COOKIE)?.value);
  return source ? `${detail} from ${source}` : detail;
}
