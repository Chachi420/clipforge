/**
 * Admin allowlist comes from the ADMIN_EMAILS env var (comma-separated), not
 * from source. First entry is the primary admin (notification recipient).
 * lib/admin.ts reads the env once at module load, so each case imports a
 * fresh copy via a cache-busting query string.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";

let n = 0;
async function loadAdmin(env: string | undefined) {
  if (env === undefined) delete process.env.ADMIN_EMAILS;
  else process.env.ADMIN_EMAILS = env;
  return import(`../lib/admin.ts?case=${n++}`) as Promise<typeof import("../lib/admin.ts")>;
}

const googleUser = (email: string, confirmed = true) => ({
  email,
  email_confirmed_at: confirmed ? "2026-01-01T00:00:00Z" : null,
  app_metadata: { provider: "google", providers: ["google"] },
});

describe("admin allowlist", () => {
  it("allows every address listed in ADMIN_EMAILS", async () => {
    const { isAdminEmail } = await loadAdmin("a@example.com,b@example.com");
    assert.equal(isAdminEmail("a@example.com"), true);
    assert.equal(isAdminEmail("b@example.com"), true);
  });

  it("trims and lowercases both the setting and the candidate", async () => {
    const { isAdminEmail } = await loadAdmin("  A@Example.com , b@example.com ");
    assert.equal(isAdminEmail("a@example.com"), true);
    assert.equal(isAdminEmail(" B@EXAMPLE.COM "), true);
  });

  it("rejects addresses that are not listed", async () => {
    const { isAdminEmail } = await loadAdmin("a@example.com");
    assert.equal(isAdminEmail("mallory@example.com"), false);
    assert.equal(isAdminEmail(null), false);
    assert.equal(isAdminEmail(""), false);
  });

  it("uses the first entry as the primary admin", async () => {
    const { ADMIN_EMAIL } = await loadAdmin("a@example.com,b@example.com");
    assert.equal(ADMIN_EMAIL, "a@example.com");
  });

  it("locks everyone out when ADMIN_EMAILS is unset or blank", async () => {
    for (const env of [undefined, "", " , "]) {
      const { isAdminEmail, isAdminUser, ADMIN_EMAIL } = await loadAdmin(env);
      assert.equal(ADMIN_EMAIL, "");
      assert.equal(isAdminEmail(""), false);
      assert.equal(isAdminUser(googleUser("")), false);
    }
  });

  it("still requires a confirmed Google sign-in", async () => {
    const { isAdminUser } = await loadAdmin("a@example.com");
    assert.equal(isAdminUser(googleUser("a@example.com")), true);
    assert.equal(isAdminUser(googleUser("a@example.com", false)), false);
    assert.equal(
      isAdminUser({ ...googleUser("a@example.com"), app_metadata: { provider: "email", providers: ["email"] } }),
      false
    );
  });
});
