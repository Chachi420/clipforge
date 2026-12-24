import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { rankReels } from "../lib/reel-ranking.ts";

const reels = [
  { id: "r1", drive_url: "https://drive.google.com/a", title: "A" },
  { id: "r2", drive_url: "https://drive.google.com/b", title: null },
  { id: "r3", drive_url: "https://drive.google.com/c", title: "C" },
];
const clip = (id: string, reel_id: string) => ({ id, reel_id, post_url: `https://x/${id}`, platform: "instagram", clipper: "Sam" });

describe("rankReels", () => {
  it("ranks reels by the summed views of their clips, unused reels last", () => {
    const r = rankReels(reels, [clip("c1", "r1"), clip("c2", "r2"), clip("c3", "r2")], { c1: 500, c2: 300, c3: 400 });
    assert.deepEqual(r.reels.map((x) => [x.reelId, x.clips, x.views]), [["r2", 2, 700], ["r1", 1, 500], ["r3", 0, 0]]);
  });

  it("ranks clips by views and carries the reel's Drive link", () => {
    const r = rankReels(reels, [clip("c1", "r1"), clip("c2", "r2")], { c1: 10, c2: 20 });
    assert.deepEqual(r.clips.map((c) => [c.clipId, c.views, c.driveUrl]), [["c2", 20, reels[1].drive_url], ["c1", 10, reels[0].drive_url]]);
  });

  it("counts a clip with no view reading as 0 and drops clips of unknown reels", () => {
    const r = rankReels(reels, [clip("c1", "r1"), clip("c9", "gone")], {});
    assert.equal(r.clips.length, 1);
    assert.equal(r.clips[0].views, 0);
  });
});
