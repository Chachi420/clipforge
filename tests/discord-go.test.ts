/** The Join buttons go through /go/discord so every click can be counted. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DISCORD_INVITE_URL, discordGo } from "../lib/discord-invite.ts";
import { GET, dynamic } from "../app/go/discord/route.ts";

describe("/go/discord", () => {
  it("names the button it came from", () => {
    assert.equal(discordGo("nav"), "/go/discord?from=nav");
    assert.equal(discordGo("a b&c"), "/go/discord?from=a%20b%26c");
  });

  it("redirects to the Discord invite", () => {
    const res = GET();
    assert.equal(res.status, 302);
    assert.equal(res.headers.get("location"), DISCORD_INVITE_URL);
  });

  it("is dynamic, so a cached redirect cannot hide clicks", () => {
    assert.equal(dynamic, "force-dynamic");
  });
});
