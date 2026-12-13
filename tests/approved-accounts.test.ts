import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withApprovedPages } from "../lib/approved-accounts.ts";
import type { SocialAccount } from "../lib/types.ts";

const account = (over: Partial<SocialAccount>): SocialAccount => ({
  id: "a1", platform: "instagram", handle: "@page", verified: false,
  verificationCode: "CF-ABC234", followerCount: 0, verifiedAt: null, ...over,
});
const clip = (handle: string, platform = "instagram") => ({ platform: platform as "instagram", accountHandle: handle });

describe("withApprovedPages", () => {
  it("adds a page from an approved clip once, as approved and not verified", () => {
    const out = withApprovedPages([], [clip("@page"), clip("@Page")]);
    assert.equal(out.length, 1);
    assert.equal(out[0].handle, "@page");
    assert.equal(out[0].approved, true);
    assert.equal(out[0].verified, false);
    assert.equal(out[0].verificationCode, "");
  });

  it("marks a connected account instead of listing it twice", () => {
    const out = withApprovedPages([account({ handle: "@Page" })], [clip("@page")]);
    assert.equal(out.length, 1);
    assert.equal(out[0].id, "a1");
    assert.equal(out[0].approved, true);
  });

  it("keeps the same name on two platforms apart", () => {
    assert.equal(withApprovedPages([account({})], [clip("@page", "tiktok")]).length, 2);
  });

  it("ignores clips with no page name and leaves other accounts unapproved", () => {
    const out = withApprovedPages([account({})], [clip("")]);
    assert.equal(out.length, 1);
    assert.equal(out[0].approved, false);
  });
});
