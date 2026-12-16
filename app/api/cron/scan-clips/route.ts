import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { later, pruneEvents, recordCron } from "@/lib/flow-log";
import { scanViews } from "@/lib/view-scan";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function run(request: NextRequest): Promise<NextResponse> {
  // Fail closed: without CRON_SECRET there is no way to authenticate the
  // caller, so refuse to run. Vercel Cron sends
  // `Authorization: Bearer <CRON_SECRET>` automatically when the env var is
  // set — no User-Agent sniffing (anyone can forge a User-Agent header).
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "Cron is not configured (CRON_SECRET missing)" },
      { status: 503 }
    );
  }
  const header = request.headers.get("authorization") ?? "";
  if (header !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const supabase = createServiceClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase service client not configured" },
      { status: 503 }
    );
  }

  const result = { daysLeftTicked: 0, errors: [] as string[] };

  // Once-daily tick (vercel.json: 0 2 * * * = 02:00 UTC). The hour check keeps
  // a hand-run of this route at another hour from taking off an extra day.
  // Decrement days_left on active campaigns; a campaign
  // that reaches 0 is auto-paused (brands/admins can resume it manually).
  if (new Date().getUTCHours() === 2) {
    const { data: ticking, error: tickError } = await supabase
      .from("campaigns")
      .select("id, days_left")
      .eq("status", "active")
      .gt("days_left", 0);
    if (tickError) {
      result.errors.push(`days_left tick failed: ${tickError.message}`);
    } else {
      for (const c of ticking ?? []) {
        const next = Math.max(0, (c.days_left ?? 1) - 1);
        const { error: updError } = await supabase
          .from("campaigns")
          .update(next === 0 ? { days_left: 0, status: "paused" } : { days_left: next })
          .eq("id", c.id);
        if (updError) {
          result.errors.push(`days_left tick failed for campaign ${c.id}: ${updError.message}`);
        } else {
          result.daysLeftTicked += 1;
        }
      }
    }
  }

  try {
    const scan = await scanViews(supabase);
    return NextResponse.json({ ...scan, daysLeftTicked: result.daysLeftTicked, errors: [...result.errors, ...scan.errors] });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

/** Every run is recorded, so a job that stops running shows up too. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const startedAt = Date.now();
  const res = await run(request);
  if (res.status !== 401) {
    later(recordCron("cron_scan", res, startedAt));
    later(pruneEvents());
  }
  return res;
}
