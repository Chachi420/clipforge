import { it } from "node:test";
import assert from "node:assert/strict";
import { cleanHandle } from "../lib/handle.ts";

// One account = one stored handle, however the clipper typed it.
it("stores one form of a handle however it was typed", () => {
  const typed = [
    "buttiememes", "@buttiememes", " @Buttiememes ",
    "https://www.instagram.com/buttiememes/", "instagram.com/Buttiememes?igsh=abc", "m.instagram.com/buttiememes",
  ];
  for (const t of typed) assert.equal(cleanHandle("instagram", t), "@buttiememes", t);
  assert.equal(cleanHandle("instagram", "@some.name_1"), "@some.name_1", "dots are part of Instagram handles");
  assert.equal(cleanHandle("youtube", "https://youtube.com/@Mr-Beast"), "@mr-beast");
  assert.equal(cleanHandle("youtube", "@CanalEspañol"), "@canalespañol", "YouTube allows other scripts");
});

it("rejects input that is not a profile", () => {
  const bad: [Parameters<typeof cleanHandle>[0], string][] = [
    ["instagram", ""], ["instagram", "@"], ["instagram", "two words"],
    ["instagram", "https://www.instagram.com/"], ["instagram", "instagram.com"],
    ["instagram", "https://www.instagram.com/p/C0abc123/"], ["instagram", "instagram.com/reel/xyz"],
    ["youtube", "https://www.youtube.com/channel/UCX6OQ3DkcsbYNE6H8uQQuVA"], ["youtube", "youtube.com/c/Name"],
    ["youtube", "https://youtube.com/watch?v=dQw4w9WgXcQ"],
    ["instagram", "https://www.tiktok.com/@someone"], ["youtube", "instagram.com/someone"],
  ];
  for (const [platform, input] of bad) assert.throws(() => cleanHandle(platform, input), `${platform}: ${input}`);
});
