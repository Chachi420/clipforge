/**
 * extractYouTubeVideoId decides which video we look up for ownership AND
 * publish time, so it must agree with what YouTube actually plays: a link
 * that parses to an id the API can't resolve would skip both checks.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { extractYouTubeVideoId } from "../lib/youtube.ts";

const ID = "dQw4w9WgXcQ";

describe("extractYouTubeVideoId", () => {
  const ok: [string, string][] = [
    ["watch link", `https://www.youtube.com/watch?v=${ID}`],
    ["watch link with extra params", `https://www.youtube.com/watch?v=${ID}&t=30s&list=PL1`],
    ["short link", `https://youtu.be/${ID}`],
    ["short link with tracking param", `https://youtu.be/${ID}?si=abc`],
    ["short link with trailing path (YouTube still plays the video)", `https://youtu.be/${ID}/x`],
    ["short link with trailing slash", `https://youtu.be/${ID}/`],
    ["shorts", `https://www.youtube.com/shorts/${ID}`],
    ["embed", `https://www.youtube.com/embed/${ID}`],
    ["live", `https://www.youtube.com/live/${ID}`],
    ["mobile host", `https://m.youtube.com/watch?v=${ID}`],
  ];
  for (const [name, url] of ok) {
    it(`parses ${name}`, () => assert.equal(extractYouTubeVideoId(url), ID));
  }

  const bad: [string, string][] = [
    ["no id", "https://youtu.be/"],
    ["id too short", "https://www.youtube.com/watch?v=abc"],
    ["id with junk characters", "https://www.youtube.com/watch?v=dQw4w9WgXc%2F"],
    ["look-alike host", `https://youtu.be.evil.example/${ID}`],
    ["channel page", "https://www.youtube.com/@someone"],
    ["not a url", "dQw4w9WgXcQ"],
  ];
  for (const [name, url] of bad) {
    it(`rejects ${name}`, () => assert.equal(extractYouTubeVideoId(url), null));
  }
});
