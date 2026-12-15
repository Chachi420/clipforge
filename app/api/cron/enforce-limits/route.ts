import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { later, recordCron } from "@/lib/flow-log";
import { enforceLimits } from "@/lib/campaign-limits";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * GET /api/cron/enforce-limits — daily, after the view scan: total what each
 * campaign owes and pause any that has reached its budget cap or its brand's
 * funds. Separate from the scan so a slow platform fetch there can never use
 * up the time this needs.
 *
 * Auth: fails closed, `Authorization: Bearer <CRON_SECRET>` only.
 */
async function run(request: NextRequest): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Cron is not configured (CRON_SECRET missing)" }, { status: 503 });
  }
  if ((request.headers.get("authorization") ?? "") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const supabase = createServiceClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase service client not configured" }, { status: 503 });
  }

  try {
    const { paused, errors } = await enforceLimits(supabase, null);
    for (const message of errors) console.error(`enforce-limits: ${message}`);
    // A campaign that couldn't be checked must show as a failed cron run.
    return NextResponse.json({ paused, errors }, { status: errors.length > 0 ? 500 : 200 });
  } catch (e: any) {
    console.error("enforce-limits:", e);
    return NextResponse.json({ error: "limit check failed" }, { status: 500 });
  }
}

/** Every run is recorded, so a job that stops running shows up too. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const startedAt = Date.now();
  const res = await run(request);
  if (res.status !== 401) {
    later(recordCron("cron_limits", res, startedAt));
  }
  return res;
}
