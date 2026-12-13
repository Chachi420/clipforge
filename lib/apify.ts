// Apify helpers: post stats (views, likes, author, post date) and profile
// bios for Instagram and TikTok. Requires APIFY_API_TOKEN.
//
// Every call uses Apify's run-sync endpoint with an explicit run timeout, so
// Apify itself stops a slow run at our deadline: we never keep paying for a
// run we stopped waiting for. Failures come back as a reason (and are logged
// with it), never as fabricated numbers: missing data stays missing.
//
// NOTE: this scrapes public pages. The platforms' ToS prohibit scraping;
// Apify absorbs the operational side, but actors break or get rate-limited
// when the platforms change. Treat results as best-effort, never as audited
// truth.

export type ScrapedPlatform = "instagram" | "tiktok";

const API = "https://api.apify.com/v2";
const ACTORS: Record<ScrapedPlatform, string> = {
  instagram: "apify~instagram-scraper",
  tiktok: "clockworks~tiktok-scraper",
};
// Links per actor run; more links are split into parallel runs.
const MAX_URLS_PER_RUN = 50;
// The run-sync endpoint answers within 300 s at most.
const MAX_RUN_SECONDS = 280;
// Extra wait on our side after Apify's own run timeout, for the response.
const RESPONSE_GRACE_MS = 15_000;

/** Why a lookup returned nothing. Only "not_found" and "empty" are about
 *  the clipper's account; the rest are on our side. */
export type LookupFailure = "no_token" | "auth" | "credit" | "timeout" | "failed";

function token(): string | null {
  return process.env.APIFY_API_TOKEN || null;
}

function num(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Every failed run is on our side (token, credit, outage), and callers degrade
 *  to manual review without saying so: record it where an admin will see it.
 *  Loaded on demand because this module also runs in plain Node (tests). */
function failed(platform: ScrapedPlatform, failure: LookupFailure): { failure: LookupFailure } {
  import("./flow-log")
    .then((m) => m.recordFlow({ flow: "apify", error: `Apify ${failure}`, detail: platform }))
    .catch(() => {/* the caller has already logged the cause */});
  return { failure };
}

/** Run an actor to completion (or until timeoutSec) and return its items. */
async function runActor(
  platform: ScrapedPlatform,
  input: Record<string, unknown>,
  timeoutSec: number
): Promise<{ items: any[] } | { failure: LookupFailure }> {
  const t = token();
  if (!t) {
    console.error(`[apify] ${platform}: APIFY_API_TOKEN is not set`);
    return failed(platform, "no_token");
  }
  const secs = Math.min(Math.max(10, Math.round(timeoutSec)), MAX_RUN_SECONDS);
  const url = `${API}/acts/${ACTORS[platform]}/run-sync-get-dataset-items?timeout=${secs}&clean=true&format=json`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(secs * 1000 + RESPONSE_GRACE_MS),
    });
    if (!res.ok) {
      const failure: LookupFailure =
        res.status === 401 || res.status === 403 ? "auth"
        : res.status === 402 ? "credit"
        : res.status === 408 ? "timeout"
        : "failed";
      // 401/403 = bad token, 402 = out of Apify credit, 408 = run too slow.
      console.error(`[apify] ${platform}: HTTP ${res.status} (${failure})`);
      return failed(platform, failure);
    }
    const items = await res.json();
    if (!Array.isArray(items)) {
      console.error(`[apify] ${platform}: unexpected response shape`);
      return failed(platform, "failed");
    }
    return { items };
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    console.error(`[apify] ${platform}: ${timedOut ? "timed out" : "request failed"}: ${errText(e)}`);
    return failed(platform, timedOut ? "timeout" : "failed");
  }
}

// ── Post stats ───────────────────────────────────────────────

export interface PostStats {
  views: number | null;
  likes: number | null;
  comments: number | null;
  /** The post author's username (no @, as the platform returns it), for authorship checks. */
  ownerUsername: string | null;
  /** The post's publish time as returned (ISO string or epoch), or null if absent. */
  postedAt: string | number | null;
}

/** Map one instagram-scraper dataset item to our stats shape. Missing data stays null. */
export function toInstagramStats(item: any): PostStats {
  const ts = item?.timestamp;
  return {
    // Reels expose videoViewCount; image posts have no view count —
    // leave it null rather than inventing one from likes.
    views: num(item?.videoViewCount ?? item?.videoPlayCount),
    likes: num(item?.likesCount),
    comments: num(item?.commentsCount),
    ownerUsername: item?.ownerUsername ? String(item.ownerUsername).replace(/^@/, "") : null,
    postedAt: typeof ts === "string" || typeof ts === "number" ? ts : null,
  };
}

/** Map one tiktok-scraper dataset item to our stats shape. Missing data stays null. */
export function toTikTokStats(item: any): PostStats {
  const ts = item?.createTimeISO ?? item?.createTime;
  return {
    views: num(item?.playCount),
    likes: num(item?.diggCount),
    comments: num(item?.commentCount),
    ownerUsername: item?.authorMeta?.name ? String(item.authorMeta.name).replace(/^@/, "") : null,
    postedAt: typeof ts === "string" || typeof ts === "number" ? ts : null,
  };
}

/** The id that ties a returned item to the link we sent: Instagram's
 *  shortcode, TikTok's numeric video id. */
function postIdOf(platform: ScrapedPlatform, url: string): string | null {
  const re = platform === "instagram" ? /\/(?:reel|reels|p|tv)\/([A-Za-z0-9_-]+)/ : /\/(?:video|photo)\/(\d+)/;
  try {
    return new URL(url).pathname.match(re)?.[1] ?? null;
  } catch {
    return null;
  }
}

async function fetchStatsChunk(platform: ScrapedPlatform, targets: string[], timeoutSec: number) {
  const out = new Map<string, PostStats>();
  const input =
    platform === "instagram"
      ? { directUrls: targets, resultsType: "posts", resultsLimit: targets.length }
      : { postURLs: targets, resultsPerPage: 1, shouldDownloadVideos: false, shouldDownloadCovers: false, shouldDownloadAvatars: false };
  const run = await runActor(platform, input, timeoutSec);
  if ("failure" in run) return out;

  const byId = new Map<string, string>();
  for (const u of targets) {
    const id = postIdOf(platform, u);
    if (id) byId.set(platform === "instagram" ? id.toLowerCase() : id, u);
  }
  for (const item of run.items) {
    if (item?.error) continue;
    const id = platform === "instagram" ? String(item?.shortCode ?? "").toLowerCase() : String(item?.id ?? "");
    const key = byId.get(id);
    if (key) out.set(key, platform === "instagram" ? toInstagramStats(item) : toTikTokStats(item));
  }
  const missed = targets.length - out.size;
  if (missed > 0) console.error(`[apify] ${platform}: no stats for ${missed} of ${targets.length} link(s)`);
  return out;
}

/**
 * Stats for public post links, keyed by the input URL (trimmed). An empty or
 * partial map means "no data" for the missing links, never zero views.
 */
export async function fetchPostStats(
  platform: ScrapedPlatform,
  urls: string[],
  timeoutSec = MAX_RUN_SECONDS
): Promise<Map<string, PostStats>> {
  const all = [...new Set(urls.map((u) => u.trim()).filter(Boolean))];
  if (all.length === 0) return new Map();
  const chunks: string[][] = [];
  for (let i = 0; i < all.length; i += MAX_URLS_PER_RUN) chunks.push(all.slice(i, i + MAX_URLS_PER_RUN));
  // Side by side, so the daily scan fits its time limit.
  const maps = await Promise.all(chunks.map((c) => fetchStatsChunk(platform, c, timeoutSec)));
  return new Map(maps.flatMap((m) => [...m]));
}

// ── Profiles (bio-code verification) ─────────────────────────

export type ProfileLookup =
  | { status: "ok"; username: string | null; bio: string; followers: number | null; platformUserId: string | null }
  /** No such account (deleted, renamed, typo). */
  | { status: "not_found" }
  /** TikTok only shows a bio next to a video: the account has none (or is private). */
  | { status: "empty" }
  | { status: "unavailable"; failure: LookupFailure | "unreadable" };

const NOT_FOUND = /not[ _-]?found|doesn.?t exist|does not exist/i;

/** Read one profile's bio and follower count. Exported for the tests. */
export function toProfileLookup(platform: ScrapedPlatform, items: any[]): ProfileLookup {
  const item = items[0] as Record<string, any> | undefined;
  if (!item) return { status: "unavailable", failure: "unreadable" };
  if (item.error || item.errorCode) {
    // Page problems arrive as an item, not a failed run. Only a missing page
    // is the clipper's typo; a login wall or rate limit is ours.
    const why = `${item.errorCode ?? ""} ${item.error ?? ""} ${item.errorDescription ?? ""}`.trim();
    console.error(`[apify] ${platform} profile lookup error: ${why.slice(0, 200)}`);
    if (/PROFILE_EMPTY/i.test(why)) return { status: "empty" };
    return NOT_FOUND.test(why) ? { status: "not_found" } : { status: "unavailable", failure: "unreadable" };
  }
  if (platform === "tiktok") {
    const a = item.authorMeta ?? {};
    if (typeof a.signature !== "string") return { status: "unavailable", failure: "unreadable" };
    return {
      status: "ok",
      username: typeof a.name === "string" ? a.name : null,
      bio: a.signature,
      followers: num(a.fans),
      platformUserId: a.id != null ? String(a.id) : null,
    };
  }
  const bio = item.biography ?? item.bio ?? item.profileBio;
  if (typeof bio !== "string") return { status: "unavailable", failure: "unreadable" };
  return {
    status: "ok",
    username: typeof item.username === "string" ? item.username : null,
    bio,
    followers: num(item.followersCount ?? item.followers_count ?? item.followers ?? item.edge_followed_by?.count),
    platformUserId: item.id != null ? String(item.id) : null,
  };
}

/** Scrape a public profile's bio and follower count for bio-code verification. */
export async function fetchProfile(platform: ScrapedPlatform, handle: string, timeoutSec: number): Promise<ProfileLookup> {
  const h = handle.trim().replace(/^@/, "");
  if (!h) return { status: "not_found" };
  const input =
    platform === "instagram"
      ? { directUrls: [`https://www.instagram.com/${h}/`], resultsType: "details", resultsLimit: 1 }
      : { profiles: [h], resultsPerPage: 1, shouldDownloadVideos: false, shouldDownloadCovers: false, shouldDownloadAvatars: false };
  const run = await runActor(platform, input, timeoutSec);
  if ("failure" in run) return { status: "unavailable", failure: run.failure };
  return toProfileLookup(platform, run.items);
}
