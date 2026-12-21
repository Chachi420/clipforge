"use server";
import { revalidatePath } from "next/cache";
import { attempt } from "./action-result";
import { isAdminUser } from "./admin";
import { logAdminActionInternal } from "./admin-internal";
import { getSessionUser } from "./auth";
import { createServiceClient } from "./supabase/service";
import { refreshActiveEarnedTotals } from "./earned-totals";
import { scanViews, type ScanResult } from "./view-scan";

/** Admin only: run the daily view scan now. Also updates the
 *  earned totals the budget bars show. The cron's days-left countdown and the
 *  budget check (which pauses campaigns) stay on their daily schedule. */
async function refreshAllViews__impl(): Promise<ScanResult> {
  const user = await getSessionUser();
  if (!user || !isAdminUser(user)) throw new Error("Not authorized");
  const db = createServiceClient();
  if (!db) throw new Error("The database isn't configured.");
  // ponytail: no lock, two admins pressing at once just scan twice; add one if Apify cost matters.
  const scan = await scanViews(db);
  const result = { ...scan, errors: [...scan.errors, ...(await refreshActiveEarnedTotals(db))] };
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
