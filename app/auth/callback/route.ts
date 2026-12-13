import { NextResponse } from "next/server";
import { exchangeCodeForSession } from "@/lib/auth";
import { syncDiscordIdentity } from "@/lib/discord/link";
import { failedCallbackPath, linkErrorUrl } from "@/lib/auth-callback-error";

/** After OAuth, send brand logins to /brand (via ?next=) and everyone else to /dashboard. */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next");
  const safeNext =
    next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";

  let exchangeError: string | null = null;
  if (code) {
    const { error, session } = await exchangeCodeForSession(code);
    if (!error) {
      // Discord sign-in or "Link Discord": store the link, auto-join clippers
      // to the Wondeed server and sync their roles. Best-effort, bounded so a
      // slow Discord API never blocks the login.
      if (session?.user) {
        const problem = await Promise.race([
          syncDiscordIdentity(
            session.user,
            // Only a Discord login carries a Discord token. Never hand another
            // provider's token (e.g. Google's) to Discord.
            searchParams.get("via") === "discord" ? session.provider_token : null,
            safeNext.startsWith("/brand") ? "brand" : "clipper"
          ),
          new Promise<null>((r) => setTimeout(() => r(null), 6000)),
        ]);
        if (problem) return NextResponse.redirect(`${origin}${linkErrorUrl(problem)}`);
      }
      return NextResponse.redirect(`${origin}${safeNext}`);
    }
    exchangeError = error.message;
  }
  // No code, or the exchange failed: Supabase put the reason in the query
  // (e.g. a failed Link Discord). Show it instead of dropping it.
  if (exchangeError || searchParams.get("error")) {
    console.warn("[auth/callback] failed:", searchParams.get("error_description") ?? searchParams.get("error") ?? exchangeError);
  }
  return NextResponse.redirect(`${origin}${failedCallbackPath(searchParams, exchangeError)}`);
}
