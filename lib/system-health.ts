/**
 * Live checks of everything the clipper flows depend on, for /api/health and
 * /admin/system. Each check asks the real service, so a changed setting or an
 * expired key shows up without waiting for a clipper to hit it.
 */
import { discord, discordEnabled } from "./discord/config";
import { failingFlows, LOOKBACK_MS, type FlowRow } from "./failing-flows";
import { createServiceClient } from "./supabase/service";

const TIMEOUT_MS = 5000;
const CRON_MAX_AGE_MS = 26 * 3_600_000; // daily job; Hobby may start it up to an hour late
const MAX_ROWS = 1000;

export type Check = { name: string; ok: boolean; note?: string };

const get = (url: string, headers: Record<string, string> = {}) =>
  fetch(url, { headers, redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });

async function signInStarts(provider: "google" | "discord", host: string): Promise<boolean> {
  const res = await get(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/authorize?provider=${provider}`);
  const to = res.headers.get("location");
  return Boolean(to) && new URL(to!).hostname === host;
}

async function botAnswers(): Promise<boolean> {
  if (!discordEnabled()) return false;
  return (await get(`https://discord.com/api/v10/guilds/${discord.guildId}`, { Authorization: `Bot ${discord.botToken}` })).ok;
}

async function apifyAccepts(): Promise<boolean> {
  const token = process.env.APIFY_API_TOKEN;
  return Boolean(token) && (await get("https://api.apify.com/v2/users/me", { Authorization: `Bearer ${token}` })).ok;
}

async function recentEvents(): Promise<Check[]> {
  const db = createServiceClient();
  if (!db) return [{ name: "database", ok: false, note: "no service key" }];
  const { data, error } = await db
    .from("app_events")
    .select("flow, kind, detail, created_at")
    .neq("kind", "user")
    .gte("created_at", new Date(Date.now() - LOOKBACK_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(MAX_ROWS);
  if (error) return [{ name: "database", ok: false }];
  const failing = failingFlows((data ?? []) as FlowRow[], Date.now());
  const { data: lastScan } = await db
    .from("app_events").select("created_at").eq("flow", "cron_scan")
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  // No scan recorded yet = just deployed, not late.
  const late = lastScan ? Date.now() - Date.parse((lastScan as { created_at: string }).created_at) > CRON_MAX_AGE_MS : false;
  return [
    { name: "database", ok: true },
    { name: "flows", ok: failing.length === 0, note: failing.join(", ") || undefined },
    { name: "daily_scan", ok: !late },
  ];
}

const named = async (name: string, run: () => Promise<boolean>): Promise<Check> => {
  try {
    return { name, ok: await run() };
  } catch (e) {
    console.error(`[health] ${name}:`, (e as Error).message);
    return { name, ok: false };
  }
};

export async function checkHealth(): Promise<Check[]> {
  const [events, ...live] = await Promise.all([
    recentEvents().catch((e): Check[] => {
      console.error("[health] database:", (e as Error).message);
      return [{ name: "database", ok: false }];
    }),
    named("google_sign_in", () => signInStarts("google", "accounts.google.com")),
    named("discord_sign_in", () => signInStarts("discord", "discord.com")),
    named("discord_bot", botAnswers),
    named("apify", apifyAccepts),
  ]);
  return [...events, ...live];
}
