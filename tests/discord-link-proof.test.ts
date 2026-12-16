/**
 * Who may get a Discord written onto their Wondeed profile. A linked Discord
 * can operate the account through the bot, so "the auth user has a Discord
 * identity" is never enough on its own.
 */
import "./helpers/discord-stubs.ts";
import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { DISCORD_UNPROVEN, syncDiscordIdentity } = await import("../lib/discord/link.ts");

const DISCORD_ID = "123456789012345678";

function setup(opts: { saved?: string | null; tokenOwner?: string } = {}) {
  const writes: any[] = [];
  const q: any = {
    from: () => q,
    select: () => q,
    eq: () => q,
    neq: () => ((q.lookingForOthers = true), q),
    maybeSingle: async () => {
      const others = q.lookingForOthers;
      q.lookingForOthers = false;
      return { data: others ? null : { discord_id: opts.saved ?? null, discord_linked_at: null }, error: null };
    },
    update: (row: any) => {
      writes.push(row);
      return { eq: async () => ({ error: null }) };
    },
  };
  (globalThis as any).__stubs = {
    createServiceClient: () => q,
    getTokenUserId: async () => opts.tokenOwner ?? DISCORD_ID,
    getGuildMember: async () => null,
  };
  return writes;
}

const user = (email: string, discordEmail = "clipper@example.test", verified = true) => ({
  id: "me",
  email,
  identities: [
    { provider: "google", identity_data: {} },
    { provider: "discord", identity_data: { provider_id: DISCORD_ID, name: "clipper", email: discordEmail, email_verified: verified } },
  ],
});

const run = (u: any, providerToken: string | null, signedInBefore: string | null) =>
  syncDiscordIdentity(u, { providerToken, signedInBefore }, "clipper");

describe("attaching a Discord to a profile", () => {
  it("Connect Discord while signed in: attached", async () => {
    const writes = setup();
    assert.equal(await run(user("me@example.test"), "tok", "me"), null);
    assert.equal(writes[0]?.discord_id, DISCORD_ID);
  });

  it("Discord sign-in where the verified email is the account's own: attached", async () => {
    const writes = setup();
    assert.equal(await run(user("clipper@example.test"), "tok", null), null);
    assert.equal(writes[0]?.discord_id, DISCORD_ID);
  });

  it("a Google sign-in never attaches a Discord that happens to be on the user", async () => {
    const writes = setup();
    assert.equal(await run(user("me@example.test"), null, null), null);
    assert.equal(await run(user("me@example.test"), null, "me"), null);
    assert.deepEqual(writes, []);
  });

  it("a Discord sign-in that lands in an account with someone else's email is refused", async () => {
    const writes = setup();
    assert.equal(await run(user("stranger@example.test"), "tok", null), DISCORD_UNPROVEN);
    assert.equal(await run(user("stranger@example.test"), "tok", "another-user"), DISCORD_UNPROVEN);
    assert.deepEqual(writes, []);
  });

  it("an unverified email match is not proof", async () => {
    const writes = setup();
    assert.equal(await run(user("clipper@example.test", "clipper@example.test", false), "tok", null), DISCORD_UNPROVEN);
    assert.deepEqual(writes, []);
  });

  it("a token belonging to a different Discord is refused", async () => {
    const writes = setup({ tokenOwner: "999999999999999999" });
    assert.equal(await run(user("me@example.test"), "tok", "me"), DISCORD_UNPROVEN);
    assert.deepEqual(writes, []);
  });

  it("a Discord that is already attached keeps refreshing on any sign-in", async () => {
    const writes = setup({ saved: DISCORD_ID });
    assert.equal(await run(user("me@example.test"), null, null), null);
    assert.equal(writes[0]?.discord_id, DISCORD_ID);
  });
});
