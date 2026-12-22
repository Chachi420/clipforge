"use server";
import { revalidatePath } from "next/cache";
import { attempt } from "./action-result";
import { isAdminUser } from "./admin";
import { logAdminActionInternal } from "./admin-internal";
import { getSessionUser } from "./auth";
import { createServiceClient } from "./supabase/service";
import { enforceLimits } from "./campaign-limits";
import { scanViews, type ScanResult } from "./view-scan";

/** Admin only: run the daily view scan now. Then the budget check: it updates
 *  the earned totals the budget bars show and ends any campaign that reached
 *  its cap, so a bar never says 100% on a campaign still taking clips.
 *  The cron's days-left countdown stays on its daily schedule. */
async function refreshAllViews__impl(): Promise<ScanResult> {
  const user = await getSessionUser();
  if (!user || !isAdminUser(user)) throw new Error("Not authorized");
  const db = createServiceClient();
  if (!db) throw new Error("The database isn't configured.");
  // ponytail: no lock, two admins pressing at once just scan twice; add one if Apify cost matters.
  const scan = await scanViews(db);
  // Active campaigns only: an ended one gains no new spend.
  const { data: active, error: activeError } = await db.from("campaigns").select("id").eq("status", "active");
  const limits = activeError
    ? { paused: [], errors: [`budget check skipped: ${activeError.message}`] }
    : await enforceLimits(db, (active ?? []).map((c: { id: string }) => c.id));
  const result = { ...scan, ended: limits.paused.length, errors: [...scan.errors, ...limits.errors] };
  const updated = result.youtubeUpdated + result.instagramUpdated + result.tiktokUpdated;
  await logAdminActionInternal({
    actor: user.email ?? "admin",
    action: "refresh_views",
    targetType: "clips",
    targetId: "all",
    summary: `Refreshed views: ${updated} of ${result.scanned} clips updated`,
    metadata: { ...result },
  });
  // Every page that shows views (dashboards, campaign pages, admin) reads fresh numbers.
  revalidatePath("/", "layout");
  return result;
}

export async function refreshAllViews() {
  return attempt(refreshAllViews__impl);
}
