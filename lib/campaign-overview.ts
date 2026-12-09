"use server";

import { getSessionUser } from "./auth";
import { getUserRole } from "./brand-db";
import { isLive } from "./db";
import * as mock from "./mock";
import { createServiceClient } from "./supabase/service";
import { summarisePayouts, type CampaignOverview, type PayoutRow } from "./campaign-overview-math";

/** Demo dataset run through the same math as production. */
function demoOverview(slug: string): CampaignOverview | null {
  const c = mock.campaigns.find((m) => m.slug === slug);
  if (!c) return null;
  const clips = mock.clips.filter((k) => k.campaignId === c.id);
  const rows: PayoutRow[] = mock.payoutCycles
    .filter((p) => p.campaignId === c.id)
    .map((p) => ({
      user_id: mock.profile.id,
      status: p.status === "paid" ? "paid" : "pending",
      estimated_amount: p.estimatedAmount,
      final_amount: null,
      total_views: p.totalViews,
    }));
  return {
    clipCount: clips.length,
    totalViews: clips.reduce((s, k) => s + k.views, 0),
    ...summarisePayouts(rows),
  };
}

/**
 * Aggregate numbers for the campaign overlay: clips, views, paid out, and
 * the anonymous top 3. Clippers can only read their own clips/payouts under
 * RLS, so this reads with the service role and returns numbers only.
 * Returns null when stats can't be loaded; the overlay shows the rest.
 * Called only when an overlay opens — never per card.
 */
export async function getCampaignOverview(slug: string): Promise<CampaignOverview | null> {
  if (typeof slug !== "string" || slug.length === 0 || slug.length > 120) return null;
  if (!isLive()) return demoOverview(slug);

  const user = await getSessionUser().catch(() => null);
  if (!user) return null;
  // Clipper dashboard only: a brand account must not pull another brand's spend.
  if ((await getUserRole(user.id).catch(() => null)) === "brand") return null;
  const db = createServiceClient();
  if (!db) return null;

  try {
    // Pending briefs aren't public: same visibility as getCampaigns().
    const { data: camp } = await db
      .from("campaigns")
      .select("id")
      .eq("slug", slug)
      .neq("status", "pending")
      .maybeSingle();
    if (!camp) return null;
    const id = (camp as { id: string }).id;

    const [statsRes, cyclesRes] = await Promise.all([
      db.rpc("campaign_stats", { c_id: id }),
      db.from("payout_cycles").select("id").eq("campaign_id", id),
    ]);
    if (statsRes.error) throw statsRes.error;
    if (cyclesRes.error) throw cyclesRes.error;

    const cycleIds = (cyclesRes.data ?? []).map((c: { id: string }) => c.id);
    let rows: PayoutRow[] = [];
    if (cycleIds.length > 0) {
      const { data, error } = await db
        .from("payouts")
        .select("user_id, status, estimated_amount, final_amount, total_views")
        .in("cycle_id", cycleIds);
      if (error) throw error;
      rows = (data ?? []) as PayoutRow[];
    }

    const stats = Array.isArray(statsRes.data) ? statsRes.data[0] : statsRes.data;
    return {
      clipCount: Number(stats?.clip_count ?? 0),
      totalViews: Number(stats?.total_views ?? 0),
      ...summarisePayouts(rows),
    };
  } catch (e) {
    console.error("[campaign-overview] failed:", slug, e instanceof Error ? e.message : e);
    return null;
  }
}
