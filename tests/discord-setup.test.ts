/** The server setup script must not change what a live server already has. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const GUILD = "1";
const path = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));

function setup(server: object = {}, ...args: string[]): string {
  return execFileSync(
    process.execPath,
    ["--import", path("./helpers/fake-discord.mjs"), path("../scripts/discord-setup.mjs"), ...args],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        DISCORD_APP_ID: "2",
        DISCORD_BOT_TOKEN: "fake",
        DISCORD_GUILD_ID: GUILD,
        FAKE_SERVER: JSON.stringify(server),
      },
    }
  );
}

const channel = (name: string, overwrites: object[] = []) => ({ id: `c-${name}`, name, type: 0, permission_overwrites: overwrites });
const hidden = [{ id: GUILD, type: 0, allow: "0", deny: "1024" }];
const registered = /REQ PUT \/applications\/2\/guilds\/1\/commands/;

describe("discord-setup", () => {
  it("leaves existing channels and their permissions alone", () => {
    const out = setup({ channels: [channel("general", hidden), channel("support"), channel("welcome")] });
    assert.doesNotMatch(out, /REQ PATCH/);
    assert.doesNotMatch(out, /REQ POST \/channels\/c-welcome\/messages/);
    assert.match(out, /already there[\s\S]*#general/);
  });

  it("welcomes people in a channel it created itself", () => {
    assert.match(setup(), /REQ POST \/channels\/\d+\/messages/);
  });

  it("does not replace another bot's commands unless told to", () => {
    const server = { commands: [{ name: "upi" }, { name: "link" }] };
    const out = setup(server);
    assert.doesNotMatch(out, registered);
    assert.match(out, /\/upi/);
    assert.match(setup(server, "--replace-commands"), registered);
  });

  it("updates its own commands without being told", () => {
    assert.match(setup({ commands: [{ name: "link" }, { name: "earnings" }] }), registered);
  });

  it("will not point reviews at a channel everyone can read", () => {
    const out = setup({ channels: [channel("admin-review")] });
    assert.doesNotMatch(out, /DISCORD_CHANNEL_ADMIN_REVIEW=c-admin-review/);
    assert.match(out, /admin-review.*everyone/i);
  });

  it("uses an existing private review channel", () => {
    assert.match(setup({ channels: [channel("admin-review", hidden)] }), /DISCORD_CHANNEL_ADMIN_REVIEW=c-admin-review/);
  });
});
