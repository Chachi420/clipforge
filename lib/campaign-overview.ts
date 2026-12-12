"use server";

import { roundCents } from "./payout-math";
import { getSessionUser } from "./auth";
import { getUserRole } from "./brand-db";
import { isLive } from "./db";
import * as mock from "./mock";
import { createServiceClient } from "./supabase/service";
import { dropHidden } from "./campaign-visibility";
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
    // "*" because visibility_min_followers (036) may not exist yet.
    const { data: camp } = await db
      .from("campaigns")
      .select("*")
      .eq("slug", slug)
      .neq("status", "pending")
      .maybeSingle();
    if (!camp) return null;
    const id = (camp as { id: string }).id;
    const min = (camp as { visibility_min_followers?: number | null }).visibility_min_followers ?? null;
    // Follower rule: no stats for a campaign this clipper can't see.
    if ((await dropHidden(db, user.id, [{ id, visibilityMinFollowers: min }])).length === 0) return null;

    const [statsRes, payoutsRes, unpaidRes] = await Promise.all([
      db.rpc("campaign_stats", { c_id: id }),
      // Filtered through the join: no list of cycle ids to outgrow the URL.
      db
        .from("payouts")
        .select("user_id, status, estimated_amount, final_amount, total_views, payout_cycles!inner(campaign_id)")
        .eq("payout_cycles.campaign_id", id),
      db.from("campaign_unpaid").select("amount").eq("campaign_id", id).maybeSingle(),
    ]);
    if (statsRes.error) throw statsRes.error;
    if (payoutsRes.error) throw payoutsRes.error;
    if (unpaidRes.error) throw unpaidRes.error;
    const rows = (payoutsRes.data ?? []) as unknown as PayoutRow[];
    const summary = summarisePayouts(rows);

    const stats = Array.isArray(statsRes.data) ? statsRes.data[0] : statsRes.data;
    return {
      clipCount: Number(stats?.clip_count ?? 0),
      totalViews: Number(stats?.total_views ?? 0),
      ...summary,
      // Earned but not yet requested counts as earned.
      totalEarned: roundCents(summary.totalEarned + Number((unpaidRes.data as any)?.amount ?? 0)),
    };
  } catch (e) {
    console.error("[campaign-overview] failed:", slug, e instanceof Error ? e.message : e);
    return null;
  }
}
