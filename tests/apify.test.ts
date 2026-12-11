/**
 * The Apify adapter (lib/apify.ts) with fetch faked: which run it starts,
 * how it reads TikTok and Instagram items, and how failures are classified,
 * since those decide what a clipper is told.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fetchPostStats, fetchProfile } from "../lib/apify.ts";

const realFetch = globalThis.fetch;
const realError = console.error;
let requests: { url: string; body: any }[] = [];

function reply(status: number, body: unknown) {
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    requests.push({ url: String(url), body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
}

beforeEach(() => {
  requests = [];
  process.env.APIFY_API_TOKEN = "test-token";
  console.error = () => {};
});
afterEach(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
});

const tiktokItem = (id: string, name = "ana") => ({
  id,
  playCount: 1200,
  diggCount: 30,
  commentCount: 4,
  createTimeISO: "2026-12-11T10:00:00.000Z",
  authorMeta: { name, signature: "memes CF-AB2345", fans: 88, id: "6800" },
});

describe("post stats", () => {
  it("asks Apify to stop the run at our deadline (run-sync with a timeout)", async () => {
    reply(201, []);
    await fetchPostStats("tiktok", ["https://www.tiktok.com/@ana/video/111"], 90);
    assert.match(requests[0].url, /clockworks~tiktok-scraper\/run-sync-get-dataset-items\?timeout=90/);
    assert.deepEqual(requests[0].body.postURLs, ["https://www.tiktok.com/@ana/video/111"]);
  });

  it("matches TikTok items to links by video id and reads views and author", async () => {
    reply(201, [tiktokItem("222", "bo"), tiktokItem("111")]);
    const a = "https://www.tiktok.com/@ana/video/111?lang=en";
    const stats = await fetchPostStats("tiktok", [a, "https://www.tiktok.com/@bo/video/222"]);
    assert.equal(stats.get(a)?.views, 1200);
    assert.equal(stats.get(a)?.ownerUsername, "ana");
    assert.equal(stats.size, 2);
  });

  it("splits more than 50 links into several runs instead of dropping the rest", async () => {
    reply(201, []);
    const urls = Array.from({ length: 120 }, (_, i) => `https://www.instagram.com/reel/c${i}/`);
    await fetchPostStats("instagram", urls);
    assert.deepEqual(requests.map((r) => r.body.directUrls.length), [50, 50, 20]);
  });

  it("returns no data, never zeros, when Apify refuses the run", async () => {
    reply(402, { error: { type: "not-enough-usage" } });
    const stats = await fetchPostStats("instagram", ["https://www.instagram.com/reel/x/"]);
    assert.equal(stats.size, 0);
  });
});

describe("profile lookups", () => {
  it("reads a TikTok bio, followers and account id", async () => {
    reply(201, [tiktokItem("1")]);
    assert.deepEqual(await fetchProfile("tiktok", "@ana", 60), {
      status: "ok", username: "ana", bio: "memes CF-AB2345", followers: 88, platformUserId: "6800",
    });
  });

  it("tells a typo apart from a page our scraper couldn't open", async () => {
    reply(201, [{ error: "not_found", errorDescription: "Page not found" }]);
    assert.deepEqual(await fetchProfile("instagram", "nobody", 60), { status: "not_found" });
    reply(201, [{ error: "login_required", errorDescription: "Redirected to login" }]);
    assert.equal((await fetchProfile("instagram", "someone", 60)).status, "unavailable");
  });

  it("reports a TikTok account with no videos as empty", async () => {
    reply(201, [{ errorCode: "PROFILE_EMPTY", error: "Profile has no videos" }]);
    assert.deepEqual(await fetchProfile("tiktok", "new", 60), { status: "empty" });
  });

  it("names the cause when the run itself fails", async () => {
    reply(402, {});
    assert.deepEqual(await fetchProfile("instagram", "me", 60), { status: "unavailable", failure: "credit" });
    delete process.env.APIFY_API_TOKEN;
    assert.deepEqual(await fetchProfile("instagram", "me", 60), { status: "unavailable", failure: "no_token" });
  });
});
