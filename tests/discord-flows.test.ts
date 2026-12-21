/**
 * What the bot does for payouts and account linking, driven through the real
 * handler. Only the database, website actions and Discord API are faked.
 */
import "./helpers/discord-stubs.ts";
import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { planInteraction } = await import("../lib/discord/interactions.ts");
const { adminPayoutsReady } = await import("../lib/discord/notify.ts");
const { CONNECTABLE_PLATFORMS } = await import("../lib/types.ts");

let calls: [string, ...unknown[]][] = [];
const record = (name: string, result?: unknown) => (...args: unknown[]) => {
  calls.push([name, ...args]);
  return result;
};
const called = (name: string) => calls.filter((c) => c[0] === name);

function stub(overrides: Record<string, unknown> = {}) {
  calls = [];
  (globalThis as any).__stubs = {
    botActingConfigured: () => true,
    runAsUser: (_id: string, fn: () => unknown) => fn(),
    userIdForDiscord: async () => "user-1",
    createServiceClient: () => null,
    readUserPayouts: async () => [],
    readPayoutMethods: async () => [{ id: "m1", type: "usdt_eth", address: "0xabcdef1234567890" }],
    loadOwed: async () => ({ total: 25 }),
    requestPayout: async (id?: string) => (record("requestPayout")(id), { ok: true, data: { amount: 25 } }),
    markPayoutPaid: async (id: string) => (record("markPayoutPaid")(id), { ok: true }),
    rejectPayoutRequest: async (id: string) => (record("rejectPayoutRequest")(id), { ok: true }),
    getPendingPayouts: async () => [
      { id: "p1", displayName: "Ana", amount: 12, campaignName: "C", period: "now", method: "upi", address: "a@b" },
    ],
    connectSocialAccount: async (...args: unknown[]) => (record("connect")(...args), { ok: true, data: {} }),
    waitUntil: () => {},
    sendChannelMessage: async (...args: unknown[]) => record("sendChannelMessage")(...args),
    ...overrides,
  };
}

const member = { user: { id: "42", username: "ana" } };

async function command(name: string, options: unknown[] = []): Promise<any> {
  const plan = await planInteraction({ id: "1", type: 2, token: "t", member, data: { name, options } } as any);
  return plan.work!();
}

async function press(customId: string, message?: any): Promise<any> {
  const plan = await planInteraction({ id: "1", type: 3, token: "t", member, data: { custom_id: customId }, message } as any);
  return plan.work!();
}

const buttons = (payload: any): any[] => (payload.components ?? []).flatMap((r: any) => r.components);
const ids = (payload: any): string[] => buttons(payload).map((b) => b.custom_id).filter(Boolean);
const text = (payload: any): string => JSON.stringify(payload);

/** The review message an admin taps on: one payout row. */
const reviewMessage = () => ({
  id: "m",
  embeds: [{ title: "Payout ready" }],
  components: [
    { type: 1, components: [{ type: 2, custom_id: "adm:pay:paid:p1" }, { type: 2, custom_id: "adm:pay:reject:p1" }] },
  ],
});

describe("/earnings", () => {
  beforeEach(() => stub());

  it("shows the balance and offers to request it", async () => {
    const reply = await command("earnings");
    assert.match(text(reply), /Available to request.*\$25\.00/);
    assert.match(text(reply), /Payouts go to","value":"USDT \(ETH\), 0xabcd…7890/);
    assert.ok(ids(reply).includes("payreq:m1"));
  });

  it("has no request button while a request is waiting", async () => {
    stub({ readUserPayouts: async () => [{ status: "pending", amount: 30, campaignName: "C", requestedAt: "2026-12-14T10:00:00+00:00" }] });
    const reply = await command("earnings");
    assert.match(text(reply), /Requested, not yet paid.*\$30\.00/);
    assert.ok(!ids(reply).includes("payreq:m1"));
  });

  it("still answers, without a button, when the balance can't be worked out", async () => {
    stub({ loadOwed: async () => { throw new Error("snapshots fetch failed"); } });
    const reply = await command("earnings");
    assert.match(text(reply), /Available to request","value":"—/);
    assert.doesNotMatch(text(reply), /snapshots/);
    assert.ok(!ids(reply).includes("payreq:m1"));
  });

  it("never reads a failed lookup as $0 or as no payout method", async () => {
    stub({ readUserPayouts: async () => null, readPayoutMethods: async () => null });
    const reply = await command("earnings");
    assert.match(text(reply), /Requested, not yet paid","value":"—/);
    assert.match(text(reply), /Paid out","value":"—/);
    assert.doesNotMatch(text(reply), /payout-method add|No payout requests yet/);
    assert.ok(!ids(reply).includes("payreq:m1"));
  });
});

describe("/payout-method list", () => {
  const list = () => command("payout-method", [{ type: 1, name: "list" }]);

  it("names the methods and stars the one that gets the money", async () => {
    stub();
    assert.match(text(await list()), /⭐ USDT \(ETH\) · 0xabcd…7890/);
  });

  it("says so when they couldn't be loaded", async () => {
    stub({ readPayoutMethods: async () => null });
    assert.match((await list()).content, /couldn't load/);
  });
});

describe("Request payout button", () => {
  it("requests through the website action and confirms the amount", async () => {
    stub();
    const reply = await press("payreq:m1");
    assert.deepEqual(called("requestPayout"), [["requestPayout", "m1"]]);
    assert.match(reply.content, /\$25\.00/);
  });

  it("shows the website's reason when the request is refused", async () => {
    stub({ requestPayout: async () => ({ ok: false, error: "Add a payout method first." }) });
    assert.match((await press("payreq")).content, /Add a payout method first/);
  });
});

describe("rejecting a payout", () => {
  beforeEach(() => stub());

  it("is offered next to Mark paid in /admin payouts", async () => {
    const reply = await command("admin", [{ type: 1, name: "payouts" }]);
    assert.deepEqual(ids(reply), ["adm:pay:paid:p1", "adm:pay:reject:p1"]);
  });

  it("is offered on new payout review messages", async () => {
    stub({ createServiceClient: () => null });
    process.env.DISCORD_BOT_TOKEN ||= "x";
    const { discord } = await import("../lib/discord/config.ts");
    Object.assign(discord, { botToken: "x", guildId: "g" });
    discord.channels.adminReview = "chan";
    adminPayoutsReady({
      cycleLabel: "today",
      campaignName: "C",
      payouts: [{ id: "p1", clipperName: "Ana", amount: 12, method: "upi", address: "a@b" }],
    });
    const [, , message] = called("sendChannelMessage")[0] as [string, string, any];
    assert.deepEqual(ids(message), ["adm:pay:paid:p1", "adm:pay:reject:p1"]);
  });

  it("asks to confirm first and changes nothing", async () => {
    const reply = await press("adm:pay:reject:p1", reviewMessage());
    assert.deepEqual(ids(reply), ["adm:pay:rejectyes:p1", "adm:pay:keep:p1"]);
    assert.match(reply.content, /all of this clipper/i);
    assert.equal(called("rejectPayoutRequest").length, 0);
    assert.equal(called("markPayoutPaid").length, 0);
  });

  it("rejects, and never marks paid, once confirmed", async () => {
    const reply = await press("adm:pay:rejectyes:p1", reviewMessage());
    assert.deepEqual(called("rejectPayoutRequest"), [["rejectPayoutRequest", "p1"]]);
    assert.equal(called("markPayoutPaid").length, 0);
    assert.match(text(reply), /rejected by ana/);
  });

  it("restores both buttons on Keep", async () => {
    const reply = await press("adm:pay:keep:p1", reviewMessage());
    assert.deepEqual(ids(reply), ["adm:pay:paid:p1", "adm:pay:reject:p1"]);
    assert.equal(called("rejectPayoutRequest").length + called("markPayoutPaid").length, 0);
  });

  it("leaves Mark paid working", async () => {
    await press("adm:pay:paid:p1", reviewMessage());
    assert.deepEqual(called("markPayoutPaid"), [["markPayoutPaid", "p1"]]);
  });
});

describe("/accounts connect", () => {
  it("only offers platforms clips can be submitted from", () => {
    const commands = JSON.parse(readFileSync(new URL("../lib/discord/commands.json", import.meta.url), "utf8"));
    const connect = commands.find((c: any) => c.name === "accounts").options.find((o: any) => o.name === "connect");
    const choices = connect.options.find((o: any) => o.name === "platform").choices.map((c: any) => c.value);
    assert.deepEqual(choices, CONNECTABLE_PLATFORMS);
  });

  it("refuses X from a server with old choices", async () => {
    stub();
    const reply = await command("accounts", [
      { type: 1, name: "connect", options: [{ name: "platform", value: "x" }, { name: "handle", value: "me" }] },
    ]);
    assert.equal(called("connect").length, 0);
    assert.match(reply.content, /Instagram.*YouTube.*TikTok/);
  });
});

describe("/submit", () => {
  const submit = (platform: string | null, links: string) =>
    command("submit", [
      { name: "campaign", value: "c1" },
      ...(platform ? [{ name: "platform", value: platform }] : []),
      { name: "links", value: links },
    ]);

  it("offers Instagram, YouTube and TikTok", () => {
    const commands = JSON.parse(readFileSync(new URL("../lib/discord/commands.json", import.meta.url), "utf8"));
    const opt = commands.find((c: any) => c.name === "submit").options.find((o: any) => o.name === "platform");
    assert.deepEqual(opt.choices.map((c: any) => c.value), ["instagram", "youtube", "tiktok"]);
  });

  it("names the links that aren't on the picked platform, before anything else runs", async () => {
    stub();
    const reply = await submit("instagram", "https://www.instagram.com/reel/abc/, https://youtu.be/dQw4w9WgXcQ");
    assert.match(reply.content, /picked \*\*Instagram\*\*/);
    assert.match(reply.content, /youtu\.be/);
    assert.doesNotMatch(reply.content, /instagram\.com\/reel/);
  });

  it("asks for links when none were pasted", async () => {
    stub();
    const reply = await submit("tiktok", "not a link");
    assert.match(reply.content, /separated by commas/);
  });
});

describe("someone whose Discord isn't connected", () => {
  for (const name of ["clips", "earnings", "link"]) {
    it(`/${name} gives one Start clipping button that starts the connect step`, async () => {
      stub({ userIdForDiscord: async () => null });
      const reply = await command(name);
      assert.equal(buttons(reply).length, 1);
      assert.equal(buttons(reply)[0].label, "Start clipping");
      assert.match(buttons(reply)[0].url, /\/dashboard\/connect-discord\?start=1&utm_source=discord&utm_medium=bot$/);
      assert.doesNotMatch(text(reply), /Sign in (to Wondeed )?with Discord/);
    });
  }
});

describe("when we can't tell whether someone is connected", () => {
  const down = async () => {
    throw new Error("We couldn't reach Wondeed. Please try again in a minute.");
  };

  for (const name of ["clips", "link", "campaigns"]) {
    it(`/${name} says so instead of telling them to connect`, async () => {
      stub({ userIdForDiscord: down });
      const reply = await command(name);
      assert.match(text(reply), /couldn't reach Wondeed/);
      assert.doesNotMatch(text(reply), /not connected/);
    });
  }

  it("autocomplete answers with no choices instead of failing", async () => {
    const query: any = new Proxy({}, { get: (_t, k) => (k === "then" ? undefined : () => query) });
    stub({ userIdForDiscord: down, createServiceClient: () => query });
    const plan = await planInteraction({ id: "1", type: 4, token: "t", member, data: { name: "submit", options: [{ name: "campaign", type: 3, value: "", focused: true }] } } as any);
    assert.deepEqual(plan.immediate.data.choices, []);
  });
});

describe("userIdForDiscord", () => {
  const db = (result: { data: unknown; error: unknown }) => {
    const q: any = { from: () => q, select: () => q, eq: () => q, maybeSingle: async () => result };
    return () => q;
  };
  const lookup = async () => (await import("../lib/discord/link.ts")).userIdForDiscord("42");

  it("finds the connected account, or null when there is none", async () => {
    stub({ createServiceClient: db({ data: { id: "user-1" }, error: null }) });
    assert.equal(await lookup(), "user-1");
    stub({ createServiceClient: db({ data: null, error: null }) });
    assert.equal(await lookup(), null);
  });

  it("throws when the read fails: that is not the same as not connected", async () => {
    stub({ createServiceClient: db({ data: null, error: { message: "timeout" } }) });
    await assert.rejects(lookup(), /couldn't reach Wondeed/);
    stub({ createServiceClient: () => null });
    await assert.rejects(lookup(), /couldn't reach Wondeed/);
  });
});
