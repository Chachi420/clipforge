"use server";

/**
 * Randomiser campaigns (#175). STUBS: the contract other code builds against.
 * Each body is replaced by its owner; signatures must not change.
 * Submitting from a held reel goes through uploadClips (lib/actions.ts).
 */
import { attempt, type ActionResult } from "./action-result";
import type { HeldReel, ReelUploadResult, ReelRankRow, ReelClipRankRow } from "./reel-types";

const notBuilt = async (): Promise<never> => {
  throw new Error("Not built yet.");
};

/** The reel this clipper holds on this campaign, without claiming one. */
export async function getMyReel(campaignId: string): Promise<ActionResult<HeldReel | null>> {
  return attempt(() => notBuilt());
}

/** Hold a reel for this clipper (or return the one they hold). null = none left for them. */
export async function getReel(campaignId: string): Promise<ActionResult<HeldReel | null>> {
  return attempt(() => notBuilt());
}

/** Brand only: add reels from CSV text (drive_link, optional title). Add-only. */
export async function uploadReels(campaignId: string, csvText: string): Promise<ActionResult<ReelUploadResult>> {
  return attempt(() => notBuilt());
}

/** Brand owner or admin: turn the randomiser on/off. */
export async function setRandomiser(campaignId: string, on: boolean): Promise<ActionResult<void>> {
  return attempt(() => notBuilt());
}

/** Brand owner or admin: how many reels the campaign has, and how many are held. */
export async function getReelCounts(campaignId: string): Promise<ActionResult<{ total: number; held: number }>> {
  return attempt(() => notBuilt());
}

/** Admin only: reels and clips ranked by approved views. */
export async function getReelRanking(
  campaignId: string
): Promise<ActionResult<{ reels: ReelRankRow[]; clips: ReelClipRankRow[] }>> {
  return attempt(() => notBuilt());
}
