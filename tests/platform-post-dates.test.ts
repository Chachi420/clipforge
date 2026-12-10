/**
 * The platform clients must surface the post's publish time, since the
 * freshness rule can't be checked without it. Network is stubbed.
 */
import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fetchVideoStats, resolveVideoOwner } from "../lib/youtube.ts";
import { toInstagramStats } from "../lib/apify.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function stubFetch(body: unknown, seen: string[] = []) {
  globalThis.fetch = (async (url: string | URL | Request) => {
    seen.push(String(url));
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  return seen;
}

describe("YouTube publish time", () => {
  it("fetchVideoStats returns publishedAt and asks for the snippet part", async () => {
    process.env.YOUTUBE_API_KEY = "k";
    const seen = stubFetch({
      items: [
        {
          id: "vid1",
          snippet: { publishedAt: "2026-12-10T09:00:00Z" },
          statistics: { viewCount: "1200", likeCount: "10", commentCount: "2" },
        },
      ],
    });
    const out = await fetchVideoStats(["vid1"]);
    assert.deepEqual(out.get("vid1"), {
      views: 1200,
      likes: 10,
      comments: 2,
      publishedAt: "2026-12-10T09:00:00Z",
    });
    assert.match(decodeURIComponent(seen[0]), /part=snippet,statistics/);
  });

  it("fetchVideoStats leaves publishedAt null when the API omits it", async () => {
    process.env.YOUTUBE_API_KEY = "k";
    stubFetch({ items: [{ id: "vid1", statistics: { viewCount: "5" } }] });
    assert.equal((await fetchVideoStats(["vid1"])).get("vid1")?.publishedAt, null);
  });

  it("resolveVideoOwner returns channel and publish time from one call", async () => {
    process.env.YOUTUBE_API_KEY = "k";
    stubFetch({ items: [{ id: "vid1", snippet: { channelId: "UC123", publishedAt: "2026-12-10T09:00:00Z" } }] });
    assert.deepEqual(await resolveVideoOwner("vid1"), {
      channelId: "UC123",
      publishedAt: "2026-12-10T09:00:00Z",
    });
  });

  it("resolveVideoOwner is null when the video can't be read", async () => {
    process.env.YOUTUBE_API_KEY = "k";
    stubFetch({ items: [] });
    assert.equal(await resolveVideoOwner("nope"), null);
  });
});

describe("Instagram publish time", () => {
  it("maps the actor's timestamp to postedAt", () => {
    const s = toInstagramStats({
      videoViewCount: 900,
      likesCount: 4,
      commentsCount: 1,
      ownerUsername: "@someone",
      timestamp: "2026-12-10T09:00:00.000Z",
    });
    assert.equal(s.postedAt, "2026-12-10T09:00:00.000Z");
    assert.equal(s.ownerUsername, "someone");
    assert.equal(s.views, 900);
  });

  it("postedAt is null when the actor returns no timestamp", () => {
    assert.equal(toInstagramStats({ videoViewCount: 1 }).postedAt, null);
  });
});
