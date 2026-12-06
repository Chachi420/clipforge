import { NextResponse } from "next/server";
import { exchangeCodeForSession } from "@/lib/auth";
import { syncDiscordIdentity } from "@/lib/discord/link";

/** After OAuth, send brand logins to /brand (via ?next=) and everyone else to /dashboard. */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next");
  const safeNext =
    next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";

  if (code) {
    const { error, session } = await exchangeCodeForSession(code);
    if (!error) {
      // Discord sign-in or "Link Discord": store the link, auto-join clippers
      // to the Wondeed server and sync their roles. Best-effort, bounded so a
      // slow Discord API never blocks the login.
      if (session?.user) {
        await Promise.race([
          syncDiscordIdentity(
            session.user,
            // Only a Discord login carries a Discord token. Never hand another
            // provider's token (e.g. Google's) to Discord.
            searchParams.get("via") === "discord" ? session.provider_token : null,
            safeNext.startsWith("/brand") ? "brand" : "clipper"
          ),
          new Promise((r) => setTimeout(r, 6000)),
        ]);
      }
      return NextResponse.redirect(`${origin}${safeNext}`);
    }
  }
  return NextResponse.redirect(`${origin}/login`);
}
