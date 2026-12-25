/**
 * Randomiser campaigns (#175): admin ranking math. Pure, tested
 * (tests/reel-ranking.test.ts). Callers pass approved clips only.
 */
import type { ReelRankRow, ReelClipRankRow } from "./reel-types.ts";

export type RankReel = { id: string; drive_url: string; title: string | null };
export type RankClip = { id: string; reel_id: string; post_url: string; platform: string; clipper: string };

export function rankReels(
  reels: RankReel[],
  clips: RankClip[],
  views: Record<string, number>
): { reels: ReelRankRow[]; clips: ReelClipRankRow[] } {
  const byId = new Map(reels.map((r) => [r.id, r]));
  const totals = new Map<string, { clips: number; views: number }>();
  const clipRows: ReelClipRankRow[] = [];
  for (const c of clips) {
    const reel = byId.get(c.reel_id);
    if (!reel) continue;
    const v = views[c.id] ?? 0;
    const t = totals.get(c.reel_id) ?? { clips: 0, views: 0 };
    totals.set(c.reel_id, { clips: t.clips + 1, views: t.views + v });
    clipRows.push({ clipId: c.id, postUrl: c.post_url, platform: c.platform, clipper: c.clipper, driveUrl: reel.drive_url, views: v });
  }
  const reelRows: ReelRankRow[] = reels.map((r) => ({
    reelId: r.id,
    driveUrl: r.drive_url,
    title: r.title,
    ...(totals.get(r.id) ?? { clips: 0, views: 0 }),
  }));
  reelRows.sort((a, b) => b.views - a.views || b.clips - a.clips || a.driveUrl.localeCompare(b.driveUrl));
  clipRows.sort((a, b) => b.views - a.views || a.clipId.localeCompare(b.clipId));
  return { reels: reelRows, clips: clipRows };
}
