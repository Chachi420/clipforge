import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { reelLinksProblem, REEL_LINKS_RULE } from "../lib/reel-submit.ts";

describe("reelLinksProblem", () => {
  it("allows one Instagram link, one YouTube link, or one of each", () => {
    assert.equal(reelLinksProblem(["instagram"]), null);
    assert.equal(reelLinksProblem(["youtube"]), null);
    assert.equal(reelLinksProblem(["instagram", "youtube"]), null);
  });

  it("refuses two links on the same platform", () => {
    assert.equal(reelLinksProblem(["instagram", "instagram"]), REEL_LINKS_RULE);
    assert.equal(reelLinksProblem(["youtube", "instagram", "youtube"]), REEL_LINKS_RULE);
  });

  it("refuses TikTok and X", () => {
    assert.equal(reelLinksProblem(["tiktok"]), REEL_LINKS_RULE);
    assert.equal(reelLinksProblem(["instagram", "x"]), REEL_LINKS_RULE);
  });

  it("leaves unrecognised links to the normal link check", () => {
    assert.equal(reelLinksProblem([null, "youtube"]), null);
  });
});

describe("postPlatforms", () => {
  it("drops TikTok on a randomiser campaign and keeps it elsewhere", async () => {
    const { postPlatforms } = await import("../lib/reel-types.ts");
    const platforms = ["tiktok", "instagram", "youtube"];
    assert.deepEqual(postPlatforms({ platforms, randomiserEnabled: true }), ["instagram", "youtube"]);
    assert.deepEqual(postPlatforms({ platforms }), platforms);
  });
});
