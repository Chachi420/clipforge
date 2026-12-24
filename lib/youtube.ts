// YouTube Data API v3 helpers for account verification and upload checks.
// Requires YOUTUBE_API_KEY (free quota). All functions return null when the
// key is missing so callers can degrade gracefully.
import { codeInBio } from "./account-ownership.ts";

const API = "https://www.googleapis.com/youtube/v3";

function apiKey(): string | null {
  return process.env.YOUTUBE_API_KEY || null;
}

async function yt(path: string, params: Record<string, string>) {
  const key = apiKey();
  if (!key) return null;
  const q = new URLSearchParams({ ...params, key });
  const res = await fetch(`${API}${path}?${q.toString()}`, { next: { revalidate: 0 } });
  if (!res.ok) return null;
  return res.json();
}

export interface ChannelInfo {
  channelId: string;
  title: string;
  handle: string; // e.g. "@mkbhd"
  description: string;
  subscribers: number;
}

/** Resolve a channel by handle ("@mkbhd" or "mkbhd"). */
export async function resolveChannelByHandle(handle: string): Promise<ChannelInfo | null> {
  const h = handle.replace(/^@/, "").trim();
  if (!h) return null;
  const data = await yt("/channels", { part: "snippet,statistics", forHandle: h });
  const item = data?.items?.[0];
  if (!item) return null;
  return {
    channelId: item.id,
    title: item.snippet?.title ?? "",
    handle: item.snippet?.customUrl ?? `@${h}`,
    description: item.snippet?.description ?? "",
    subscribers: Number(item.statistics?.subscriberCount ?? 0),
  };
}

export interface VideoOwner {
  channelId: string;
  /** snippet.publishedAt as the API returned it (ISO string), or null if absent. */
  publishedAt: string | null;
}

/** Resolve the owning channel and publish time of a video/shorts ID (one API call). */
export async function resolveVideoOwner(videoId: string): Promise<VideoOwner | null> {
  const data = await yt("/videos", { part: "snippet", id: videoId });
  const snippet = data?.items?.[0]?.snippet;
  if (!snippet?.channelId) return null;
  return { channelId: snippet.channelId, publishedAt: snippet.publishedAt ?? null };
}

/** A channel's handle as we store it ("@name", lowercase), or null if unreadable. */
export async function resolveChannelHandle(channelId: string): Promise<string | null> {
  const data = await yt("/channels", { part: "snippet", id: channelId });
  const customUrl = data?.items?.[0]?.snippet?.customUrl;
  return typeof customUrl === "string" && customUrl ? `@${customUrl.replace(/^@/, "").toLowerCase()}` : null;
}

/**
 * Verify a YouTube account: bio must contain the verification code.
 */
export async function verifyYouTubeAccount(
  handle: string,
  code: string
): Promise<{ ok: true; channel: ChannelInfo } | { ok: false; reason: string }> {
  if (!apiKey()) {
    return { ok: false, reason: "YouTube verification is not configured yet. Try again later." };
  }
  const channel = await resolveChannelByHandle(handle);
  if (!channel) {
    return { ok: false, reason: `Could not find a YouTube channel for "${handle}". Check the handle.` };
  }
  if (!codeInBio(channel.description, code)) {
    return {
      ok: false,
      reason: `The code ${code} was not found in the channel bio. Add it to your YouTube channel description, wait a minute, then try again.`,
    };
  }
  return { ok: true, channel };
}

const VIDEO_ID = /^[\w-]{11}$/;

/**
 * Extract the video ID from a YouTube link (watch, youtu.be, shorts, embed,
 * live). Only a well-formed 11-character ID is returned: this ID decides which
 * video we check for ownership and publish time, so one the API can't resolve
 * (e.g. "ID/x" from youtu.be/ID/x) would silently skip both checks.
 */
export function extractYouTubeVideoId(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    const on = (domain: string) => host === domain || host.endsWith(`.${domain}`);
    let id: string | null = null;
    if (on("youtu.be")) {
      id = u.pathname.split("/")[1] || null;
    } else if (on("youtube.com")) {
      const path = u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/);
      id = path ? path[1] : u.searchParams.get("v");
    }
    return id && VIDEO_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** Extract author handle from a TikTok video URL via no-key oEmbed. */
export async function resolveTikTokAuthor(postUrl: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://www.tiktok.com/oembed?url=${encodeURIComponent(postUrl)}`,
      { next: { revalidate: 0 }, headers: { "User-Agent": "Mozilla/5.0" } }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const name: string = data?.author_name ?? "";
    return name.replace(/^@/, "").toLowerCase() || null;
  } catch {
    return null;
  }
}

/** Extract handle from an X/Twitter status URL. */
export function extractXHandle(postUrl: string): string | null {
  try {
    const u = new URL(postUrl);
    if (!/(^|\.)(x|twitter)\.com$/.test(u.hostname)) return null;
    const m = u.pathname.match(/^\/([^/]+)\/status\//i);
    return m ? m[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

/** Extract handle from a TikTok video URL path. */
export function extractTikTokHandle(postUrl: string): string | null {
  try {
    const u = new URL(postUrl);
    if (!u.hostname.includes("tiktok.com")) return null;
    const m = u.pathname.match(/\/@([^/]+)/);
    return m ? m[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

export interface VideoStats {
  views: number;
  likes: number;
  comments: number;
  /** snippet.publishedAt as the API returned it (ISO string), or null if absent. */
  publishedAt: string | null;
}

/**
 * Fetch view/like/comment stats for YouTube video IDs via videos.list.
 * Batches up to 50 IDs per request. Returns an empty map when YOUTUBE_API_KEY
 * is missing. Only real API numbers are ever returned — never invented.
 */
export async function fetchVideoStats(videoIds: string[]): Promise<Map<string, VideoStats>> {
  const out = new Map<string, VideoStats>();
  const key = apiKey();
  const ids = Array.from(new Set(videoIds.filter(Boolean)));
  if (!key || ids.length === 0) return out;
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    const q = new URLSearchParams({ part: "snippet,statistics", id: batch.join(","), key });
    let res: Response;
    try {
      res = await fetch(`${API}/videos?${q.toString()}`, { next: { revalidate: 0 } });
    } catch {
      continue; // network error: skip this batch, keep going
    }
    if (!res.ok) continue; // quota/API error: skip batch, never fabricate
    let data: any;
    try {
      data = await res.json();
    } catch {
      continue;
    }
    for (const item of data?.items ?? []) {
      const st = item?.statistics;
      if (!st) continue;
      out.set(item.id, {
        views: Number(st.viewCount ?? 0),
        likes: Number(st.likeCount ?? 0),
        comments: Number(st.commentCount ?? 0),
        publishedAt: item.snippet?.publishedAt ?? null,
      });
    }
  }
  return out;
}
