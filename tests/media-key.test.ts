/**
 * Which post a clip link points to (lib/media-key.ts). Two links to the same
 * post must give the same key: the database allows one live clip per key.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mediaKey } from "../lib/media-key.ts";

describe("mediaKey: YouTube", () => {
  it("gives one key for every way of writing the same video", () => {
    for (const url of [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://youtube.com/watch?v=dQw4w9WgXcQ&t=42s",
      "https://m.youtube.com/watch?feature=share&v=dQw4w9WgXcQ",
      "https://youtu.be/dQw4w9WgXcQ?si=abc",
      "https://www.youtube.com/shorts/dQw4w9WgXcQ",
      "https://www.youtube.com/watch?v=dQw4w9WgXc%51",
    ]) {
      assert.equal(mediaKey("youtube", url), "youtube:dQw4w9WgXcQ", url);
    }
  });

  it("has no key for a channel link", () => {
    assert.equal(mediaKey("youtube", "https://www.youtube.com/@someone"), null);
  });
});

describe("mediaKey: Instagram", () => {
  it("gives one key for every way of writing the same post", () => {
    for (const url of [
      "https://www.instagram.com/reel/CxYz_12-ab/",
      "https://instagram.com/reels/CxYz_12-ab",
      "https://www.instagram.com/p/CxYz_12-ab/?igsh=xyz",
      "https://www.instagram.com/tv/CxYz_12-ab/",
      "https://www.instagram.com/someone/reel/CxYz_12-ab/",
    ]) {
      assert.equal(mediaKey("instagram", url), "instagram:CxYz_12-ab", url);
    }
  });

  it("keeps the case of the code, which tells posts apart", () => {
    assert.notEqual(
      mediaKey("instagram", "https://www.instagram.com/reel/AbC/"),
      mediaKey("instagram", "https://www.instagram.com/reel/abc/")
    );
  });

  it("has no key for links that are not a post's own address", () => {
    for (const url of [
      "https://www.instagram.com/someone/",
      "https://www.instagram.com/stories/someone/12345/",
      // share links carry a share token, not the post's code
      "https://www.instagram.com/share/reel/BAxyz123/",
      "https://www.instagram.com/reel/",
      "https://instagram.com.evil.example/reel/CxYz_12-ab/",
      "not a link",
    ]) {
      assert.equal(mediaKey("instagram", url), null, url);
    }
  });
});

describe("mediaKey: TikTok", () => {
  it("gives one key for every way of writing the same video", () => {
    for (const u of [
      "https://www.tiktok.com/@ana/video/7312345678901234567",
      "https://tiktok.com/@ana/video/7312345678901234567/?is_from_webapp=1",
      "https://m.tiktok.com/@ana/video/7312345678901234567",
    ]) {
      assert.equal(mediaKey("tiktok", u), "tiktok:7312345678901234567", u);
    }
  });

  it("has no key for short links, profiles or non-numeric ids", () => {
    assert.equal(mediaKey("tiktok", "https://vm.tiktok.com/ZMabc123/"), null);
    assert.equal(mediaKey("tiktok", "https://www.tiktok.com/@ana"), null);
    assert.equal(mediaKey("tiktok", "https://www.tiktok.com/@ana/video/abc"), null);
  });
});

describe("mediaKey: X", () => {
  it("has no key (X uploads are not accepted yet)", () => {
    assert.equal(mediaKey("x", "https://x.com/a/status/1"), null);
  });
});
