import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { later, pruneEvents, recordCron } from "@/lib/flow-log";
import { extractYouTubeVideoId, fetchVideoStats } from "@/lib/youtube";
import { fetchPostStats, type ScrapedPlatform } from "@/lib/apify";
import { applyBackfill, type BackfillRow } from "@/lib/clip-freshness";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
// Apify's own limit per scrape run, leaving room in the 300 s above.
const SCRAPE_TIMEOUT_SECONDS = 240;

interface ScanResult {
  scanned: number;
  youtubeUpdated: number;
  instagramUpdated: number;
  tiktokUpdated: number;
  skipped: { tiktok: number; x: number; instagram: number };
  daysLeftTicked: number;
  postedAtBackfilled: number;
  postedAtFlagged: number;
  errors: string[];
}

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

  const result: ScanResult = {
    scanned: 0,
    youtubeUpdated: 0,
    instagramUpdated: 0,
    tiktokUpdated: 0,
    skipped: { tiktok: 0, x: 0, instagram: 0 },
    daysLeftTicked: 0,
    postedAtBackfilled: 0,
    postedAtFlagged: 0,
    errors: [],
  };

  // Once-daily tick: this route runs every 30 min, so gating on UTC hour 0
  // fires ~once per day (vercel.json: 0 2 * * * = 02:00 UTC).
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

  const { data: clips, error: clipsError } = await supabase
    .from("clips")
    .select("id, platform, post_url, posted_at, submitted_at, freshness_enforced, tracking_status")
    .eq("tracking_status", "tracking")
    .order("submitted_at", { ascending: true })
    .limit(500);

  if (clipsError) {
    return NextResponse.json({ error: clipsError.message }, { status: 500 });
  }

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

  return NextResponse.json(result);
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
