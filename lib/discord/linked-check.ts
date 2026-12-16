/**
 * Answers the Discord listener's one question: is this Discord id connected
 * to a Wondeed account? (bot-listener/ holds no database key.)
 */
import { timingSafeEqual } from "node:crypto";

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** `lookup` must throw when it can't tell: a failed read is not "not connected". */
export async function answerLinked(
  request: Request,
  secret: string | undefined,
  lookup: (discordId: string) => Promise<boolean>
): Promise<Response> {
  const given = request.headers.get("authorization") ?? "";
  if (!secret || !sameSecret(given, `Bearer ${secret}`)) return new Response("unauthorized", { status: 401 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^\d{5,25}$/.test(id)) return new Response("bad id", { status: 400 });
  try {
    return Response.json({ linked: await lookup(id) });
  } catch (e) {
    console.error("[discord] linked check failed:", e);
    return new Response("unavailable", { status: 503 });
  }
}
