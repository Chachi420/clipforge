/**
 * Clip links are matched by real hostname. Substring matching let look-alike
 * hosts through ("evil.example/instagram.com") and read box.com as X.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { detectPlatform } from "../lib/clip-platform.ts";

describe("detectPlatform", () => {
  it("recognises real platform links, incl. mobile and short hosts", () => {
    const cases: [string, string][] = [
      ["https://www.youtube.com/shorts/abc123", "youtube"],
      ["https://m.youtube.com/watch?v=abc", "youtube"],
      ["https://youtu.be/abc123", "youtube"],
      ["https://www.instagram.com/reel/XYZ/", "instagram"],
      ["https://www.tiktok.com/@a/video/1", "tiktok"],
      ["https://vm.tiktok.com/x", "tiktok"],
      ["https://x.com/a/status/1", "x"],
      ["https://mobile.twitter.com/a/status/1", "x"],
    ];
    for (const [url, want] of cases) assert.equal(detectPlatform(url), want, url);
  });

  it("rejects look-alike hosts and non-links", () => {
    for (const url of [
      "https://evil.example/instagram.com",
      "https://youtube.com.evil.example/v",
      "https://box.com/a",
      "https://netflix.com/title/1",
      "https://www.youtube.com.attacker.io/watch",
      "javascript:alert(1)//youtube.com",
      "tiktok.com/@a/video/1",
      "not a url",
    ]) {
      assert.equal(detectPlatform(url), null, url);
    }
  });

  it("does not flag YouTube/Instagram links that mention x.com in the path", () => {
    assert.equal(detectPlatform("https://www.youtube.com/watch?v=abc&ref=x.com"), "youtube");
    assert.equal(detectPlatform("https://www.instagram.com/reel/x.com/"), "instagram");
  });
});
