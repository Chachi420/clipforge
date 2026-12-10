import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isPostTaken } from "../lib/duplicate-post.ts";

describe("isPostTaken", () => {
  it("recognises the one-clip-per-post index and nothing else", () => {
    const taken = { code: "23505", message: 'duplicate key value violates unique constraint "clips_one_per_post"' };
    assert.equal(isPostTaken(taken), true);
    assert.equal(isPostTaken({ code: "23505", message: 'violates unique constraint "clips_pkey"' }), false);
    assert.equal(isPostTaken({ code: "42501", message: "permission denied" }), false);
    assert.equal(isPostTaken(null), false);
  });
});
