/**
 * Admin access: ADMIN_EMAIL plus the ADMIN_EMAILS env var, and every admin
 * must still be a confirmed Google sign-in (password sign-up is enabled).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";

process.env.ADMIN_EMAILS = " New.Admin@Gmail.com , other@gmail.com,";
const { isAdminUser, isAdminEmail, ADMIN_EMAIL } = await import("../lib/admin.ts");

const google = (email: string) => ({
  email,
  email_confirmed_at: "2026-01-01T00:00:00Z",
  app_metadata: { providers: ["google"] },
});

describe("admin access", () => {
  it("keeps the primary admin", () => {
    assert.equal(isAdminUser(google(ADMIN_EMAIL)), true);
  });

  it("adds ADMIN_EMAILS entries, ignoring case, spaces and empty items", () => {
    assert.equal(isAdminUser(google("new.admin@gmail.com")), true);
    assert.equal(isAdminEmail("OTHER@gmail.com"), true);
    assert.equal(isAdminEmail(""), false);
  });

  it("rejects everyone else", () => {
    assert.equal(isAdminUser(google("someone@gmail.com")), false);
  });

  it("still requires a confirmed Google sign-in for listed emails", () => {
    const listed = google("new.admin@gmail.com");
    assert.equal(isAdminUser({ ...listed, app_metadata: { providers: ["email"] } }), false);
    assert.equal(isAdminUser({ ...listed, email_confirmed_at: null }), false);
  });
});
