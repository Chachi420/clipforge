import { answerLinked } from "@/lib/discord/linked-check";
import { userIdForDiscord } from "@/lib/discord/link";

export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  return answerLinked(request, process.env.DISCORD_LISTENER_SECRET, async (id) => (await userIdForDiscord(id)) !== null);
}
