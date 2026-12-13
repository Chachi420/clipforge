import { NextResponse } from "next/server";
import { checkHealth, type Check } from "@/lib/system-health";

export const dynamic = "force-dynamic";
const REUSE_MS = 60_000;

// Public URL that calls other services: one real run per minute per instance.
let last: { at: number; checks: Promise<Check[]> } | null = null;

/** GET /api/health: 200 when every dependency answers, 503 otherwise. Names
 *  and flow names only; reasons and users are at /admin/system. */
export async function GET() {
  if (!last || Date.now() - last.at > REUSE_MS) last = { at: Date.now(), checks: checkHealth() };
  const checks = await last.checks;
  const ok = checks.every((c) => c.ok);
  return NextResponse.json({ ok, checks }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
