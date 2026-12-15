import { test } from "node:test";
import assert from "node:assert/strict";
import { classify, cleanReason } from "../lib/flow-kind.ts";

test("a stale Discord secret is our fault, a cancelled sign-in is not", () => {
  assert.equal(classify("sign_in", "Unable to exchange external code: BQDu"), "system");
  assert.equal(classify("discord_link", "Unable to exchange external code: BQDu"), "system");
  assert.equal(classify("sign_in", "access_denied"), "user");
  assert.equal(classify("discord_link", "Identity is already linked to another user"), "user");
});

test("upload messages that tell the clipper what to change raise no alert", () => {
  for (const reason of [
    "Link your Discord account before posting clips: Settings → Discord → Link Discord.",
    "This campaign only accepts instagram clips.",
    "No verified Instagram account. Verify one on the Accounts page before uploading Instagram links.",
    "One of these posts has already been submitted. Each post can only be submitted once, so none of these links were added.",
  ]) assert.equal(classify("upload", reason), "user", reason);
});

test("upload and verification failures on our side raise an alert", () => {
  assert.equal(classify("upload", "We couldn't check this campaign's funds. Please try again."), "system");
  assert.equal(classify("upload", 'column clips.foo does not exist'), "system");
  assert.equal(classify("verify_account", "Our checker couldn't load @x just now. This is on our side, not yours"), "system");
  assert.equal(classify("verify_account", "We read the bio of @x but CF-1 isn't in it yet. Save your bio with the code, then try again"), "user");
  assert.equal(classify("verify_account", "We couldn't find @x on Instagram. Check the spelling"), "user");
});

test("an old tab after a deploy is not a crash", () => {
  assert.equal(classify("page_error", "ChunkLoadError: Loading chunk 12 failed"), "user");
  assert.equal(classify("page_error", "Cannot read properties of undefined"), "system");
});

test("stored reasons carry no email address and stay short", () => {
  assert.equal(cleanReason("user a.b+c@mail.example.com\n not found"), "user [email] not found");
  assert.equal(cleanReason("handle @someone stays"), "handle @someone stays");
  assert.equal(cleanReason("x".repeat(900)).length, 300);
});
