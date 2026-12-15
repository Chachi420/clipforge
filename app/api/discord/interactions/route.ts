/**
 * Discord interactions endpoint. Set this URL as the "Interactions Endpoint
 * URL" of the Wondeed app in the Discord developer portal:
 *   https://wondeed.com/api/discord/interactions
 *
 * Every request is signature-checked (Ed25519). We answer within Discord's
 * 3-second window (usually with a "thinking…" deferral) and finish the work
 * in the background with waitUntil, then edit the reply.
 */
import { waitUntil } from "@vercel/functions";
import { discord } from "@/lib/discord/config";
import { verifyDiscordRequest } from "@/lib/discord/verify";
import { planInteraction, type Interaction } from "@/lib/discord/interactions";
import { editOriginal } from "@/lib/discord/rest";
import { recordFlow } from "@/lib/flow-log";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Instagram bio checks wait on an Apify run (up to 4 min, lib/apify.ts), and
// deferred replies run inside this function: 60 s cut them off silently.
export const maxDuration = 300;

export async function POST(request: Request) {
  const raw = await request.text();
  const ok = verifyDiscordRequest(
    discord.publicKey,
    request.headers.get("x-signature-ed25519"),
    request.headers.get("x-signature-timestamp"),
    raw
  );
  if (!ok) return new Response("invalid request signature", { status: 401 });

  let interaction: Interaction;
  try {
    interaction = JSON.parse(raw);
  } catch {
    return new Response("bad json", { status: 400 });
  }

  const plan = await planInteraction(interaction);
  if (plan.work) {
    const work = plan.work;
    const task = (async () => {
      const payload = await work();
      await editOriginal(interaction.token, payload);
    })().catch((e) =>
      recordFlow({ flow: "discord_bot", error: (e as Error).message, detail: interaction.data?.name ?? "button" })
    );
    try {
      waitUntil(task);
    } catch {
      /* local dev: the promise keeps running */
    }
  }
  return Response.json(plan.immediate);
}
