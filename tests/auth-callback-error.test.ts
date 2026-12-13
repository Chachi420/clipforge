import { test } from "node:test";
import assert from "node:assert/strict";
import { explainDiscordLinkError, failedCallbackPath, linkErrorUrl } from "../lib/auth-callback-error.ts";

test("Supabase link errors become plain English with a next step", () => {
  assert.match(explainDiscordLinkError("Identity is already linked to another user"), /different Wondeed account/);
  assert.match(explainDiscordLinkError("PKCE code verifier not found in storage."), /different browser/);
  assert.match(explainDiscordLinkError("access_denied"), /Authorize/);
  assert.equal(explainDiscordLinkError("something new"), "Discord link failed: something new");
});

const reasonOf = (path: string) => new URL(path, "https://x.test").searchParams.get("discord_error");

test("failed Link Discord returns to Settings with Supabase's reason", () => {
  const p = new URLSearchParams("via=discord&next=/dashboard/settings&error=server_error&error_description=Identity+is+already+linked+to+another+user");
  const path = failedCallbackPath(p);
  assert.ok(path.startsWith("/dashboard/settings?"));
  assert.equal(reasonOf(path), "Identity is already linked to another user");
});

test("falls back to the error code, then the exchange error", () => {
  const settings = "via=discord&next=/dashboard/settings";
  assert.equal(reasonOf(failedCallbackPath(new URLSearchParams(`${settings}&error=access_denied`))), "access_denied");
  assert.equal(reasonOf(failedCallbackPath(new URLSearchParams(settings), "code verifier missing")), "code verifier missing");
  assert.equal(reasonOf(failedCallbackPath(new URLSearchParams(settings))), "Discord linking failed.");
});

test("sign-in failures go to the matching login page with the reason", () => {
  const authErr = (p: string) => new URL(p, "https://x.test").searchParams.get("auth_error");
  const clipper = failedCallbackPath(new URLSearchParams("via=discord&error=access_denied"));
  assert.ok(clipper.startsWith("/login?"));
  assert.equal(authErr(clipper), "access_denied");
  const brand = failedCallbackPath(new URLSearchParams("next=/brand&error=x"));
  assert.ok(brand.startsWith("/brand/login?"));
  assert.equal(authErr(failedCallbackPath(new URLSearchParams(""))), "Sign-in failed. Please try again.");
});

test("reason is length-capped", () => {
  assert.equal(reasonOf(linkErrorUrl("a".repeat(500)))!.length, 200);
});
