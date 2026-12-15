/**
 * Records how each critical flow ended, in three places:
 *  - the Vercel log, as one searchable `[flow] {...}` line (kept 1 hour on Hobby)
 *  - the app_events table (30 days; shown at /admin/system, read by /api/health)
 *  - ALERT_WEBHOOK_URL, when set, for failures on our side
 *
 * Best-effort: nothing here throws or delays the flow it describes.
 */
import { waitUntil } from "@vercel/functions";
import type { ActionResult } from "./action-result";
import { classify, cleanReason, type Flow, type Kind } from "./flow-kind";
import { createClient } from "./supabase/server";
import { createServiceClient } from "./supabase/service";

const KEEP_DAYS = 30;
const WINDOW_MS = 10 * 60_000;
/** Failures stored per flow per window. The callback is public, so a script
 *  hitting it must not be able to fill the table. */
const MAX_FAILURES_PER_WINDOW = 50;
const WEBHOOK_TIMEOUT_MS = 5000;

type FlowEvent = {
  flow: Flow;
  /** Why it failed; leave out when it worked. */
  error?: string | null;
  /** Overrides the automatic user/system split. */
  kind?: Kind;
  detail?: string | null;
  userId?: string | null;
  ms?: number;
};

type Row = { flow: Flow; kind: Kind; reason: string | null; detail: string | null; user_id: string | null; ms: number | null };
type Db = NonNullable<ReturnType<typeof createServiceClient>>;

/** Keep the function alive until `p` settles, without making the user wait. */
export function later(p: Promise<unknown>): void {
  const safe = p.catch((e) => console.error("[flow] background work failed:", (e as Error).message));
  try {
    waitUntil(safe);
  } catch {
    /* not on Vercel: the promise still runs */
  }
}

export function recordFlow(e: FlowEvent): void {
  const reason = e.error ? cleanReason(e.error) : null;
  const row: Row = {
    flow: e.flow,
    kind: e.kind ?? (reason ? classify(e.flow, reason) : "ok"),
    reason,
    detail: e.detail ? cleanReason(e.detail) : null,
    user_id: e.userId ?? null,
    ms: e.ms === undefined ? null : Math.round(e.ms),
  };
  const line = `[flow] ${JSON.stringify(row)}`;
  if (row.kind === "system") console.error(line);
  else if (row.kind === "user") console.warn(line);
  else console.info(line);
  later(save(row));
}

async function save(row: Row): Promise<void> {
  const db = createServiceClient();
  if (!db) return;
  const recent = row.kind === "ok" ? [] : await recentFailures(db, row.flow);
  if (recent.length >= MAX_FAILURES_PER_WINDOW) return;
  const { error } = await db.from("app_events").insert(row);
  if (error) console.error("[flow] not stored:", error.message);
  const alreadyAlerted = recent.some((r) => r.kind === "system" && r.reason === row.reason);
  if (row.kind === "system" && !alreadyAlerted) await alert(row);
}

async function recentFailures(db: Db, flow: Flow): Promise<{ kind: Kind; reason: string | null }[]> {
  const { data, error } = await db
    .from("app_events")
    .select("kind, reason")
    .eq("flow", flow)
    .neq("kind", "ok")
    .gte("created_at", new Date(Date.now() - WINDOW_MS).toISOString())
    .limit(MAX_FAILURES_PER_WINDOW);
  if (error) console.error("[flow] recent failures unreadable:", error.message);
  return (data ?? []) as { kind: Kind; reason: string | null }[];
}

/** Slack's format; a Discord webhook takes it too with "/slack" on its URL. */
async function alert(row: Row): Promise<void> {
  const url = process.env.ALERT_WEBHOOK_URL;
  if (!url) return;
  // Slack control characters: without this a crafted reason could ping a channel.
  const safe = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/@/g, "@​");
  const who = row.user_id ? `\nClipper: https://wondeed.com/admin/clippers/${row.user_id}` : "";
  const text = `*${row.flow}* failed: ${safe(row.reason ?? "no reason given")}${who}\nAll failures: https://wondeed.com/admin/system`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
  });
  if (!res.ok) console.error(`[flow] alert webhook: HTTP ${res.status}`);
}

/**
 * Run a client-facing action and record how it ended. `judge` reads a result
 * that failed without throwing: a string is the reason, null means it worked,
 * undefined means there is nothing to record yet.
 */
export async function tracked<T>(
  flow: Flow,
  run: () => Promise<ActionResult<T>>,
  judge: (data: T) => string | null | undefined = () => null
): Promise<ActionResult<T>> {
  const started = Date.now();
  const result = await run();
  const error = result.ok ? judge(result.data) : result.error;
  if (error === undefined) return result;
  recordFlow({ flow, error, ms: Date.now() - started, userId: error ? await currentUserId() : null });
  return result;
}

async function currentUserId(): Promise<string | null> {
  try {
    const { data } = await createClient().auth.getUser();
    return data.user?.id ?? null;
  } catch {
    return null; // the failure is still recorded, just without a name
  }
}

/** Record a scheduled job from its response body ({ errors } or { error }). */
export async function recordCron(flow: "cron_scan" | "cron_limits", res: Response, startedAt: number): Promise<void> {
  const body = (await res.clone().json()) as { error?: string; errors?: string[] };
  // A post the platform returned nothing for is normal, not a broken job.
  const errors = [...(body.error ? [body.error] : []), ...(body.errors ?? [])].filter((m) => !/returned no stats/.test(m));
  const error = errors.length > 0 ? `${errors.length} error(s), first: ${errors[0]}` : null;
  recordFlow({ flow, error, ms: Date.now() - startedAt });
}

/** Delete events past their 30 days. Runs with the daily scan. */
export async function pruneEvents(): Promise<void> {
  const db = createServiceClient();
  if (!db) return;
  const { error } = await db.from("app_events").delete().lt("created_at", new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString());
  if (error) console.error("[flow] prune failed:", error.message);
}
