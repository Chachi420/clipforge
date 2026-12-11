import { it } from "node:test";
import assert from "node:assert/strict";
import { cleanHandle } from "../lib/handle.ts";

// One account = one stored handle, however the clipper typed it.
it("stores one form of a handle however it was typed", () => {
  for (const typed of ["buttiememes", "@buttiememes", " @Buttiememes ", "https://www.instagram.com/buttiememes/", "instagram.com/Buttiememes?igsh=abc"]) {
    assert.equal(cleanHandle(typed), "@buttiememes", typed);
  }
});

it("rejects input that is not a handle", () => {
  for (const bad of ["", "@", "two words", "https://www.instagram.com/"]) {
    assert.throws(() => cleanHandle(bad), bad);
  }
});
