import { DISCORD_INVITE_URL } from "../../../lib/discord-invite.ts";

// Dynamic on purpose: a static redirect is cached at the edge, so clicks would
// never reach the function and never show in Vercel's request logs.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.redirect(DISCORD_INVITE_URL, 302);
}
