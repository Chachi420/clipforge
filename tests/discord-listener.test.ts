import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { answerLinked } from "../lib/discord/linked-check.ts";

// Plain .mjs (the listener deploys on its own), so it has no type definitions.
const nudgePath = "../bot-listener/nudge.mjs";
const { createNudger, DAY_MS, LINKED_RECHECK_MS } = await import(nudgePath);

const msg = { userId: "42", inOurServer: true, bot: false, system: false, staff: false };

function setup(isLinked: (id: string) => Promise<boolean> = async () => false) {
  let t = 1_000_000;
  let lookups = 0;
  const should = createNudger({
    now: () => t,
    isLinked: (id: string) => (lookups++, isLinked(id)),
  });
  return { should, wait: (ms: number) => (t += ms), lookups: () => lookups };
}

describe("who the listener replies to", () => {
  it("someone who isn't connected", async () => {
    assert.equal(await setup().should(msg), true);
  });

  it("not bots, system messages, staff, or other servers", async () => {
    for (const patch of [{ bot: true }, { system: true }, { staff: true }, { inOurServer: false }]) {
      const s = setup();
      assert.equal(await s.should({ ...msg, ...patch }), false, JSON.stringify(patch));
      assert.equal(s.lookups(), 0, "no need to ask the website");
    }
  });

  it("once a day per person", async () => {
    const s = setup();
    assert.equal(await s.should(msg), true);
    s.wait(DAY_MS - 1);
    assert.equal(await s.should(msg), false);
    s.wait(1);
    assert.equal(await s.should(msg), true);
    assert.equal(await s.should({ ...msg, userId: "43" }), true, "another person has their own day");
  });

  it("two messages at the same moment get one reply", async () => {
    const s = setup();
    assert.deepEqual(await Promise.all([s.should(msg), s.should(msg)]), [true, false]);
  });

  it("not someone who is connected, and it doesn't ask the website on every message", async () => {
    const s = setup(async () => true);
    assert.equal(await s.should(msg), false);
    assert.equal(await s.should(msg), false);
    assert.equal(s.lookups(), 1);
    s.wait(LINKED_RECHECK_MS);
    await s.should(msg);
    assert.equal(s.lookups(), 2);
  });

  it("stays silent when the website can't answer, and tries again on the next message", async () => {
    let fail = true;
    const s = setup(async () => {
      if (fail) throw new Error("503");
      return false;
    });
    await assert.rejects(s.should(msg), /503/);
    fail = false;
    assert.equal(await s.should(msg), true);
  });
});

describe("the website's answer to the listener", () => {
  const ask = (opts: { auth?: string; id?: string; secret?: string; lookup?: () => Promise<boolean> }) =>
    answerLinked(
      new Request(`https://x.test/api/discord/linked?id=${opts.id ?? "123456789012345678"}`, {
        headers: opts.auth === undefined ? {} : { authorization: opts.auth },
      }),
      "secret" in opts ? opts.secret : "s3cret",
      opts.lookup ?? (async () => true)
    );

  it("answers with the right secret", async () => {
    const res = await ask({ auth: "Bearer s3cret" });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { linked: true });
  });

  it("is closed without the secret, with a wrong one, or when none is configured", async () => {
    assert.equal((await ask({})).status, 401);
    assert.equal((await ask({ auth: "Bearer nope" })).status, 401);
    assert.equal((await ask({ auth: "Bearer ", secret: "" })).status, 401);
    assert.equal((await ask({ auth: "Bearer undefined", secret: undefined })).status, 401);
  });

  it("rejects anything that isn't a Discord id", async () => {
    assert.equal((await ask({ auth: "Bearer s3cret", id: "abc" })).status, 400);
  });

  it("says 503, never 'not connected', when the database read fails", async () => {
    const res = await ask({ auth: "Bearer s3cret", lookup: async () => { throw new Error("db down"); } });
    assert.equal(res.status, 503);
  });
});
