/**
 * Reel reads shared by the website actions (lib/reel-actions.ts) and the MCP
 * tools (lib/mcp). Server-only, NOT "use server": every function takes a
 * service-role client and trusts its caller to have checked who may read.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { APPROVED_STATUSES } from "./clip-status";
import { latestViewsByClip } from "./admin-ledger";
import { readAllById } from "./payout-views";
import { rankReels, type RankClip, type RankReel } from "./reel-ranking";
import type { HeldReel, ReelRankRow, ReelClipRankRow } from "./reel-types";

/** The reel this clipper holds on this campaign, or null. */
export async function loadHeldReel(svc: SupabaseClient, campaignId: string, userId: string): Promise<HeldReel | null> {
  const { data, error } = await svc
    .from("reel_holds")
    .select("reel_id, campaign_reels(drive_url, title)")
    .eq("campaign_id", campaignId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error("We couldn't load your reel. Please try again.");
  const reel = (data as any)?.campaign_reels;
  return data && reel ? { reelId: (data as any).reel_id, driveUrl: reel.drive_url, title: reel.title ?? null } : null;
}

/** How many reels the campaign has, and how many clippers hold one now. */
export async function countReels(svc: SupabaseClient, campaignId: string): Promise<{ total: number; held: number }> {
  const [reels, holds] = await Promise.all([
    svc.from("campaign_reels").select("id", { count: "exact", head: true }).eq("campaign_id", campaignId),
    svc.from("reel_holds").select("reel_id", { count: "exact", head: true }).eq("campaign_id", campaignId),
  ]);
  if (reels.error || holds.error) throw new Error("We couldn't count the reels. Please try again.");
  return { total: reels.count ?? 0, held: holds.count ?? 0 };
}

/** Reels and their clips ranked by latest views, approved clips only. */
export async function loadReelRanking(
  svc: SupabaseClient,
  campaignId: string
): Promise<{ reels: ReelRankRow[]; clips: ReelClipRankRow[] }> {
  const page = async <T>(q: any, afterId: string | null, limit: number): Promise<T[]> => {
    const { data, error } = await (afterId ? q.gt("id", afterId) : q).order("id").limit(limit);
    if (error) throw new Error(`Reel ranking read failed: ${error.message}`);
    return data ?? [];
  };
  const [reels, rawClips] = await Promise.all([
    readAllById<RankReel>((after, limit) =>
      page(svc.from("campaign_reels").select("id, drive_url, title").eq("campaign_id", campaignId), after, limit)
    ),
    readAllById<any>((after, limit) =>
      page(
        svc
          .from("clips")
          .select("id, reel_id, post_url, platform, profiles!clips_user_id_fkey(display_name)")
          .eq("campaign_id", campaignId)
          .not("reel_id", "is", null)
          .in("tracking_status", [...APPROVED_STATUSES]),
        after,
        limit
      )
    ),
  ]);
  const clips: RankClip[] = rawClips.map((c) => ({
    id: c.id,
    reel_id: c.reel_id,
    post_url: c.post_url,
    platform: c.platform,
    clipper: c.profiles?.display_name || "Unknown clipper",
  }));
  const views = await latestViewsByClip(svc, clips.map((c) => c.id));
  return rankReels(reels, clips, views);
}
