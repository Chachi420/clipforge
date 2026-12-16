/**
 * Read the latest views of every tracked clip (and of matched clips still in
 * review) and save them as snapshots. Shared by the daily cron
 * (app/api/cron/scan-clips) and the admin "Refresh views now" button, so both
 * follow the same rules. Throws only when the clip list can't be read; every
 * other problem is listed in `errors`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { extractYouTubeVideoId, fetchVideoStats } from "./youtube";
import { fetchPostStats, type ScrapedPlatform } from "./apify";
import { applyBackfill, type BackfillRow } from "./clip-freshness";

// Apify's own limit per scrape run, leaving room in a 300 s function.
const SCRAPE_TIMEOUT_SECONDS = 240;

export interface ScanResult {
  scanned: number;
  youtubeUpdated: number;
  instagramUpdated: number;
  tiktokUpdated: number;
  skipped: { tiktok: number; x: number; instagram: number };
  postedAtBackfilled: number;
  postedAtFlagged: number;
  errors: string[];
}

export async function scanViews(supabase: SupabaseClient): Promise<ScanResult> {
  const result: ScanResult = {
    scanned: 0,
    youtubeUpdated: 0,
    instagramUpdated: 0,
    tiktokUpdated: 0,
    skipped: { tiktok: 0, x: 0, instagram: 0 },
    postedAtBackfilled: 0,
    postedAtFlagged: 0,
    errors: [],
  };

  const { data: clips, error: clipsError } = await supabase
    .from("clips")
    .select("id, platform, post_url, posted_at, submitted_at, freshness_enforced, tracking_status")
    .eq("tracking_status", "tracking")
    .order("submitted_at", { ascending: true })
    .limit(500);

  if (clipsError) throw new Error(`clips fetch failed: ${clipsError.message}`);

  // Clips in review whose author was matched are read too: if their campaign
  // ends before approval, only views recorded by then can be paid. They go
  // after the tracking clips, so a platform cap never drops a tracking one.
  const { data: inReview, error: reviewError } = await supabase
    .from("clips")
    .select("id, platform, post_url, posted_at, submitted_at, freshness_enforced, tracking_status")
    .eq("tracking_status", "pending_review")
    .neq("account_handle", "")
    .order("submitted_at", { ascending: true })
    .limit(500);
  if (reviewError) result.errors.push(`in-review clips fetch failed: ${reviewError.message}`);
  const toScan = [...(clips ?? []), ...(inReview ?? [])];
  const inReviewIds = new Set((inReview ?? []).map((c) => c.id));

  // One statement per group: a clip deleted by its owner mid-scan fails only
  // the in-review insert, never the tracking one.
  const saveSnapshots = async (rows: { clip_id: string }[]): Promise<{ error: string | null; saved: number }> => {
    let saved = 0;
    let failed: string | null = null;
    for (const group of [rows.filter((r) => !inReviewIds.has(r.clip_id)), rows.filter((r) => inReviewIds.has(r.clip_id))]) {
      if (group.length === 0) continue;
      const { error } = await supabase.from("clip_metric_snapshots").insert(group);
      if (error) failed = error.message;
      else saved += group.length;
    }
    return { error: failed, saved };
  };

  result.scanned = toScan.length;

  const youtubeClips: { id: string; videoId: string }[] = [];
  const scrapedClips: Record<ScrapedPlatform, { id: string; url: string }[]> = { instagram: [], tiktok: [] };
  // Clips submitted before posted_at existed (or whose date couldn't be read at
  // upload) learn their publish time from the stats fetch below.
  const needsPostedAt = new Map<string, { submitted_at: string; freshness_enforced: boolean }>();
  const backfillRows: BackfillRow[] = [];
  for (const clip of toScan) {
    // The post-date backfill only writes tracking clips.
    if (!clip.posted_at && clip.tracking_status === "tracking") {
      needsPostedAt.set(clip.id, { submitted_at: clip.submitted_at, freshness_enforced: clip.freshness_enforced });
    }
    if (clip.platform === "youtube") {
      const videoId = extractYouTubeVideoId(clip.post_url);
      if (videoId) {
        youtubeClips.push({ id: clip.id, videoId });
      } else {
        result.errors.push(`clip ${clip.id}: could not parse YouTube video id from URL`);
      }
    } else if (clip.platform === "x") {
      result.skipped.x += 1;
    } else if (clip.platform === "instagram" || clip.platform === "tiktok") {
      scrapedClips[clip.platform as ScrapedPlatform].push({ id: clip.id, url: clip.post_url });
    }
  }

  // YouTube is the only platform with a free, keyed stats API.
  // Other platforms are counted as skipped — metrics are NEVER fabricated.
  if (youtubeClips.length > 0) {
    const stats = await fetchVideoStats(youtubeClips.map((c) => c.videoId));
    if (stats.size === 0) {
      result.errors.push(
        "YouTube stats fetch returned no data (missing YOUTUBE_API_KEY or API error)"
      );
    }
    for (const c of youtubeClips) {
      const need = needsPostedAt.get(c.id);
      if (need) backfillRows.push({ id: c.id, ...need, platformPostedAt: stats.get(c.videoId)?.publishedAt });
    }
    const rows = youtubeClips
      .filter((c) => stats.has(c.videoId))
      .map((c) => {
        const s = stats.get(c.videoId)!;
        // Columns are NOT NULL — one null poisons the whole batch insert.
        return { clip_id: c.id, views: s.views ?? 0, likes: s.likes ?? 0, comments: s.comments ?? 0 };
      });
    if (rows.length > 0) {
      const { error: insertError, saved } = await saveSnapshots(rows);
      if (insertError) result.errors.push(`snapshot insert failed: ${insertError}`);
      result.youtubeUpdated = saved;
    }
    const missing = youtubeClips.length - rows.length;
    if (missing > 0) {
      result.errors.push(
        `${missing} YouTube clip(s) returned no stats (video deleted/private or API error)`
      );
    }
  }

  // Instagram and TikTok are fetched via Apify actors (best-effort scraping
  // of public posts, lib/apify.ts). Without APIFY_API_TOKEN these clips stay
  // skipped — metrics are NEVER fabricated.
  // Both platforms side by side, each capped below the function's 300 s.
  await Promise.all((Object.keys(scrapedClips) as ScrapedPlatform[]).map(async (platform) => {
    const list = scrapedClips[platform];
    if (list.length === 0) return;
    if (!process.env.APIFY_API_TOKEN) {
      result.skipped[platform] = list.length;
      result.errors.push(`${platform} stats skipped: set APIFY_API_TOKEN to enable Apify fetching`);
      return;
    }
    const stats = await fetchPostStats(platform, list.map((c) => c.url), SCRAPE_TIMEOUT_SECONDS);
    for (const c of list) {
      const need = needsPostedAt.get(c.id);
      if (need) backfillRows.push({ id: c.id, ...need, platformPostedAt: stats.get(c.url)?.postedAt });
    }
    const rows = list
      .filter((c) => stats.has(c.url))
      .map((c) => {
        const s = stats.get(c.url)!;
        // Columns are NOT NULL — one null poisons the whole batch insert.
        return { clip_id: c.id, views: s.views ?? 0, likes: s.likes ?? 0, comments: s.comments ?? 0 };
      });
    if (rows.length > 0) {
      const { error: insertError, saved } = await saveSnapshots(rows);
      if (insertError) result.errors.push(`${platform} snapshot insert failed: ${insertError}`);
      if (platform === "instagram") result.instagramUpdated = saved;
      else result.tiktokUpdated = saved;
    }
    const missing = list.length - rows.length;
    if (missing > 0) {
      result.errors.push(
        `${missing} ${platform} clip(s) returned no stats (private/deleted post, or Apify failure — see [apify] logs)`
      );
    }
  }));

  if (backfillRows.length > 0) {
    const bf = await applyBackfill(supabase, backfillRows);
    result.postedAtBackfilled = bf.backfilled;
    result.postedAtFlagged = bf.flagged;
    result.errors.push(...bf.errors);
    for (const message of bf.errors) console.error(`scan-clips: backfill: ${message}`);
  }


  return result;
}
