"use server";

/**
 * Randomiser campaigns (#175). reel tables have RLS on with no user policies
 * (050), so every read/write goes through the service client AFTER the auth
 * check in each action. Submitting from a held reel goes through uploadClips
 * (lib/actions.ts).
 */
import { revalidatePath } from "next/cache";
import { attempt } from "./action-result";
import { getSessionUser } from "./auth";
import { isAdminUser } from "./admin";
import { createServiceClient } from "./supabase/service";
import { APPROVED_STATUSES } from "./clip-status";
import { latestViewsByClip } from "./admin-ledger";
import { readAllById } from "./payout-views";
import { parseReelCsv, MAX_REEL_CSV_CHARS } from "./reel-csv";
import { rankReels, type RankClip, type RankReel } from "./reel-ranking";
import type { HeldReel, ReelClaim, ReelUploadResult, ReelRankRow, ReelClipRankRow } from "./reel-types";

type Campaign = { id: string; status: string; randomiser_enabled: boolean; brands: { owner_id: string } | null };

function service() {
  const svc = createServiceClient();
  if (!svc) throw new Error("Reels are unavailable right now. Please try again in a moment.");
  return svc;
}

async function signedIn() {
  const user = await getSessionUser();
  if (!user) throw new Error("Sign in first.");
  return user;
}

async function loadCampaign(svc: NonNullable<ReturnType<typeof createServiceClient>>, campaignId: string): Promise<Campaign> {
  const { data, error } = await svc
    .from("campaigns")
    .select("id, status, randomiser_enabled, brands(owner_id)")
    .eq("id", campaignId)
    .maybeSingle();
  if (error) {
    console.error("[reels] campaign read failed:", campaignId, error.message);
    throw new Error("We couldn't load this campaign right now. Please try again.");
  }
  if (!data) throw new Error("Campaign not found.");
  return data as unknown as Campaign;
}

/** Signed-in member of an active randomiser campaign. */
async function clipperContext(campaignId: string) {
  const user = await signedIn();
  const svc = service();
  const campaign = await loadCampaign(svc, campaignId);
  if (campaign.status !== "active") throw new Error("This campaign is not accepting clips right now.");
  if (!campaign.randomiser_enabled) throw new Error("This campaign doesn't hand out reels.");
  const { data: member, error } = await svc
    .from("campaign_members")
    .select("user_id")
    .eq("campaign_id", campaign.id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw new Error("We couldn't check your membership. Please try again.");
  if (!member) throw new Error("Join this campaign before getting a reel.");
  return { svc, userId: user.id, campaign };
}

/** The campaign's brand owner, or an admin when allowAdmin. */
async function managerContext(campaignId: string, allowAdmin: boolean) {
  const user = await signedIn();
  const svc = service();
  const campaign = await loadCampaign(svc, campaignId);
  const owner = campaign.brands?.owner_id === user.id;
  if (!owner && !(allowAdmin && isAdminUser(user))) throw new Error("Campaign not found.");
  return { svc, campaign };
}

function toHeld(row: { reel_id: string; drive_url: string; title: string | null } | null | undefined): HeldReel | null {
  return row ? { reelId: row.reel_id, driveUrl: row.drive_url, title: row.title ?? null } : null;
}

async function getMyReel__impl(campaignId: string): Promise<HeldReel | null> {
  const { svc, userId, campaign } = await clipperContext(campaignId);
  const { data, error } = await svc
    .from("reel_holds")
    .select("reel_id, campaign_reels(drive_url, title)")
    .eq("campaign_id", campaign.id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error("We couldn't load your reel. Please try again.");
  const reel = (data as any)?.campaign_reels;
  return data && reel ? toHeld({ reel_id: (data as any).reel_id, drive_url: reel.drive_url, title: reel.title }) : null;
}

async function getReel__impl(campaignId: string): Promise<ReelClaim> {
  const { svc, userId, campaign } = await clipperContext(campaignId);
  // Two tries: claim_reel returns nothing when another clipper took the
  // chosen reel a moment earlier, and a second try picks the next free one.
  for (let attemptNo = 0; attemptNo < 2; attemptNo++) {
    const { data, error } = await svc.rpc("claim_reel", { p_campaign: campaign.id, p_user: userId });
    if (error) {
      console.error("[reels] claim_reel failed:", campaign.id, error.message);
      throw new Error("We couldn't get you a reel. Please try again.");
    }
    const reel = toHeld((data as any[] | null)?.[0]);
    if (reel) return { reel };
  }
  // None: either they have a live clip from every reel, or the rest are held.
  const [{ count, error: countError }, { data: posted, error: postedError }] = await Promise.all([
    svc.from("campaign_reels").select("id", { count: "exact", head: true }).eq("campaign_id", campaign.id),
    svc
      .from("clips")
      .select("reel_id")
      .eq("campaign_id", campaign.id)
      .eq("user_id", userId)
      .not("reel_id", "is", null)
      .in("tracking_status", ["pending_review", ...APPROVED_STATUSES]),
  ]);
  if (countError || postedError) {
    console.error("[reels] no-reel reason failed:", campaign.id, (countError ?? postedError)?.message);
    throw new Error("We couldn't get you a reel. Please try again.");
  }
  const postedReels = new Set(((posted ?? []) as any[]).map((c) => c.reel_id)).size;
  return { reel: null, why: postedReels >= (count ?? 0) ? "posted_all" : "all_taken" };
}

async function uploadReels__impl(campaignId: string, csvText: string): Promise<ReelUploadResult> {
  const { svc, campaign } = await managerContext(campaignId, false);
  const text = String(csvText ?? "");
  // Same 1 MB limit the brand page checks; the browser check alone can be skipped.
  if (text.length > MAX_REEL_CSV_CHARS) throw new Error("That file is over 1 MB. Split it into smaller CSV files and upload them one by one.");
  const { rows, duplicates, errors } = parseReelCsv(text);
  if (rows.length === 0) return { added: 0, skipped: duplicates, errors: errors.length ? errors : ["The file has no reels in it."] };
  const { data, error } = await svc
    .from("campaign_reels")
    .upsert(
      rows.map((r) => ({ campaign_id: campaign.id, drive_url: r.driveUrl, title: r.title })),
      { onConflict: "campaign_id,drive_url", ignoreDuplicates: true }
    )
    .select("id");
  if (error) {
    console.error("[reels] upload failed:", campaign.id, error.message);
    throw new Error("We couldn't save the reels. Please try again.");
  }
  const added = data?.length ?? 0;
  revalidatePath("/brand", "layout");
  return { added, skipped: duplicates + rows.length - added, errors };
}

async function setRandomiser__impl(campaignId: string, on: boolean): Promise<void> {
  const { svc, campaign } = await managerContext(campaignId, true);
  const { error } = await svc.from("campaigns").update({ randomiser_enabled: on === true }).eq("id", campaign.id);
  if (error) {
    // The 050 trigger's own message is written for people.
    if (error.message.includes("Upload at least one reel")) throw new Error("Upload at least one reel before turning on the randomiser.");
    console.error("[reels] switch failed:", campaign.id, error.message);
    throw new Error("We couldn't change the randomiser. Please try again.");
  }
  revalidatePath("/brand", "layout");
  revalidatePath("/dashboard", "layout");
  revalidatePath("/admin", "layout");
}

async function getReelCounts__impl(campaignId: string): Promise<{ total: number; held: number }> {
  const { svc, campaign } = await managerContext(campaignId, true);
  const [reels, holds] = await Promise.all([
    svc.from("campaign_reels").select("id", { count: "exact", head: true }).eq("campaign_id", campaign.id),
    svc.from("reel_holds").select("reel_id", { count: "exact", head: true }).eq("campaign_id", campaign.id),
  ]);
  if (reels.error || holds.error) throw new Error("We couldn't count the reels. Please try again.");
  return { total: reels.count ?? 0, held: holds.count ?? 0 };
}

async function getReelRanking__impl(campaignId: string): Promise<{ reels: ReelRankRow[]; clips: ReelClipRankRow[] }> {
  const user = await signedIn();
  if (!isAdminUser(user)) throw new Error("Not authorized");
  const svc = service();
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

/** The reel this clipper holds on this campaign, without claiming one. */
export async function getMyReel(...args: Parameters<typeof getMyReel__impl>) {
  return attempt(() => getMyReel__impl(...args));
}

/** Hold a reel for this clipper (or return the one they hold). null = none left for them. */
export async function getReel(...args: Parameters<typeof getReel__impl>) {
  return attempt(() => getReel__impl(...args));
}

/** Brand only: add reels from CSV text (drive_link, optional title). Add-only. */
export async function uploadReels(...args: Parameters<typeof uploadReels__impl>) {
  return attempt(() => uploadReels__impl(...args));
}

/** Brand owner or admin: turn the randomiser on/off. */
export async function setRandomiser(...args: Parameters<typeof setRandomiser__impl>) {
  return attempt(() => setRandomiser__impl(...args));
}

/** Brand owner or admin: how many reels the campaign has, and how many are held. */
export async function getReelCounts(...args: Parameters<typeof getReelCounts__impl>) {
  return attempt(() => getReelCounts__impl(...args));
}

/** Admin only: reels and clips ranked by approved views. */
export async function getReelRanking(
  ...args: Parameters<typeof getReelRanking__impl>
) {
  return attempt(() => getReelRanking__impl(...args));
}
