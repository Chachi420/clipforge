/**
 * Uploading clips without a verified account, through the real uploadClips
 * action. Supabase, YouTube, Apify, Discord and the admin email are faked.
 */
import * as nodeModule from "node:module";
import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";

const { registerHooks } = nodeModule as unknown as { registerHooks(h: object): void };
const STUBBED: Record<string, string[]> = {
  "next/cache": ["revalidatePath"],
  "next/navigation": ["redirect"],
  "@vercel/functions": ["waitUntil"],
  "./supabase/server": ["createClient"],
  "./supabase/service": ["createServiceClient"],
  "./youtube": ["extractYouTubeVideoId", "resolveVideoOwner", "resolveChannelHandle", "verifyYouTubeAccount", "fetchVideoStats"],
  "./apify": ["fetchPostStats", "fetchProfile"],
  "./admin-email": ["notifyClipsSubmitted", "notifyAccountVerification"],
  "./discord/link": ["ensureCanPost"],
  "./brand-spend": ["brandSpend", "campaignSpend"],
  "./campaign-limits": ["endCampaign"],
};
registerHooks({
  resolve(spec: string, ctx: any, next: any) {
    if (!ctx.parentURL?.includes("/lib/")) return next(spec, ctx);
    const bare = spec.replace(/\.ts$/, "");
    if (bare in STUBBED) return { url: `stub:${bare}`, shortCircuit: true };
    if (spec.startsWith(".") && !spec.endsWith(".ts")) return next(`${spec}.ts`, ctx);
    return next(spec, ctx);
  },
  load(url: string, ctx: any, next: any) {
    if (!url.startsWith("stub:")) return next(url, ctx);
    const source = STUBBED[url.slice(5)]
      .map((n) => `export const ${n} = (...a) => globalThis.__fake.${n}(...a);`)
      .join("\n");
    return { format: "module", source, shortCircuit: true };
  },
});

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://localhost";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test";

type Row = Record<string, any>;
let accounts: Row[];
let duplicates: Row[];
let duplicateFilter: string;
let saved: Row[];
let emailed: Row[];
let author: string | null;
let channelHandle: string | null;
let campaign: Row;
let campaignError: Row | null;
let committed: number | Error;
let endedCalls: Row[];
let endFails: boolean;
let spendChecks: number;

function query(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  let inserted: Row[] | null = null;
  const q: any = {
    select: () => q,
    in: () => q,
    order: () => q,
    limit: () => q,
    or: (expr: string) => ((duplicateFilter = expr), q),
    eq: (c: string, v: any) => (filters.push((r) => r[c] === v), q),
    neq: (c: string, v: any) => (filters.push((r) => r[c] !== v), q),
    ilike: (c: string, v: string) =>
      (filters.push((r) => r[c].toLowerCase() === v.replace(/\\(.)/g, "$1").toLowerCase()), q),
    insert: (rows: Row[]) => ((inserted = rows), q),
    single: async () =>
      table === "campaigns" && campaignError
        ? { data: null, error: campaignError }
        : { data: run()[0] ?? null, error: null },
    maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
    then: (ok: any) => Promise.resolve({ data: run(), error: null }).then(ok),
  };
  function run(): Row[] {
    if (table === "profiles") return [{ status: "active", display_name: "Asha" }];
    if (table === "campaigns") return [campaign];
    if (table === "campaign_members") return [{ user_id: "u1" }];
    if (table === "brand_topups") return [{ amount: 1000 }];
    if (table === "social_accounts") return accounts.filter((r) => filters.every((f) => f(r)));
    if (table === "clips" && inserted) {
      saved = inserted.map((r, i) => ({ id: `clip${i}`, ...r }));
      return saved;
    }
    if (table === "clips") return duplicates;
    return [];
  }
  return q;
}
const db = { from: query, auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } };
const justNow = () => new Date(Date.now() - 60_000).toISOString();

(globalThis as any).__fake = {
  revalidatePath: () => {},
  redirect: () => { throw new Error("redirected"); },
  waitUntil: () => {},
  createClient: () => db,
  createServiceClient: () => db,
  ensureCanPost: async () => {},
  brandSpend: async () => 0,
  campaignSpend: async () => {
    spendChecks += 1;
    if (committed instanceof Error) throw committed;
    return committed;
  },
  endCampaign: async (_db: unknown, c: Row, reason: string) => {
    endedCalls.push({ id: c.id, reason });
    if (endFails) throw new Error("update failed");
  },
  notifyClipsSubmitted: async (clips: Row[]) => { emailed = clips; },
  extractYouTubeVideoId: (u: string) => new URL(u).searchParams.get("v"),
  resolveVideoOwner: async () => ({ channelId: "UC1", publishedAt: justNow() }),
  resolveChannelHandle: async () => channelHandle,
  fetchVideoStats: async () => new Map(),
  fetchPostStats: async (_p: string, urls: string[]) =>
    new Map(urls.map((u) => [u, { views: 10, likes: 1, comments: 0, ownerUsername: author, postedAt: justNow() }])),
};

const { uploadClips } = await import("../lib/actions.ts");
const REEL = "https://www.instagram.com/reel/ABC123/";
const VIDEO = "https://www.youtube.com/watch?v=abcdefghijk";
const upload = async (...urls: string[]) => (await uploadClips("c1", urls)) as any;

beforeEach(() => {
  accounts = [];
  duplicates = [];
  duplicateFilter = "";
  saved = [];
  emailed = [];
  author = "Fan.Page";
  channelHandle = "@fanchannel";
  campaignError = null;
  committed = 0;
  endedCalls = [];
  endFails = false;
  spendChecks = 0;
  campaign = { id: "c1", status: "active", brand_id: "b1", platforms: null, name: "Launch", eligibility_type: "open" };
});

describe("uploading without a verified account", () => {
  it("accepts the link, fills in the page name and holds it for review", async () => {
    const res = await upload(REEL);
    assert.equal(res.ok, true, JSON.stringify(res));
    assert.equal(saved[0].account_handle, "@fan.page");
    assert.equal(saved[0].tracking_status, "pending_review");
    assert.equal(saved[0].media_verified, false);
  });

  it("doesn't call a failed campaign read a missing campaign", async () => {
    campaignError = { code: "PGRST301", message: "No suitable key or wrong key type" };
    const res = await upload(REEL);
    assert.equal(res.ok, false);
    assert.match(res.error, /couldn't load this campaign/);
    assert.doesNotMatch(res.error, /suitable key/);
  });

  it("says a campaign that isn't there wasn't found", async () => {
    campaignError = { code: "PGRST116", message: "0 rows" };
    assert.equal((await upload(REEL)).error, "Campaign not found.");
  });

  it("fills in the YouTube channel's handle", async () => {
    assert.equal((await upload(VIDEO)).ok, true);
    assert.equal(saved[0].account_handle, "@fanchannel");
    assert.equal(saved[0].media_verified, false);
  });

  it("still accepts a link whose page can't be read, with no name", async () => {
    author = null;
    assert.equal((await upload(REEL)).ok, true);
    assert.equal(saved[0].account_handle, "");
  });

  it("tells the admin that ownership isn't proven", async () => {
    await upload(REEL);
    assert.equal(emailed[0].ownerVerified, false);
  });

  it("accepts a page other than the clipper's verified one", async () => {
    accounts = [{ user_id: "u1", platform: "instagram", handle: "@mine", verified: true }];
    assert.equal((await upload(REEL)).ok, true);
    assert.equal(saved[0].media_verified, false);
  });
});

describe("ownership that is proven still counts", () => {
  it("marks a post from the clipper's own verified page", async () => {
    accounts = [{ user_id: "u1", platform: "instagram", handle: "@Fan.Page", verified: true }];
    await upload(REEL);
    assert.equal(saved[0].media_verified, true);
    assert.equal(emailed[0].ownerVerified, true);
  });

  it("refuses a post from a page another clipper has verified", async () => {
    accounts = [{ user_id: "u2", platform: "instagram", handle: "@fan.page", verified: true }];
    const res = await upload(REEL);
    assert.equal(res.ok, false);
    assert.match(res.error, /@fan\.page is already verified by another Wondeed account/);
    assert.equal(saved.length, 0);
  });

  it("refuses a YouTube video from a channel another clipper has verified", async () => {
    accounts = [{ user_id: "u2", platform: "youtube", handle: "@fanchannel", platform_user_id: "UC1", verified: true }];
    assert.equal((await upload(VIDEO)).ok, false);
    assert.equal(saved.length, 0);
  });
});

describe("a verified YouTube channel is matched by its id", () => {
  beforeEach(() => {
    accounts = [{ user_id: "u2", platform: "youtube", handle: "@oldname", platform_user_id: "UC1", verified: true }];
  });
  it("after the channel was renamed", async () => {
    assert.match((await upload(VIDEO)).error, /already verified by another/);
  });
  it("when the channel's handle can't be read", async () => {
    channelHandle = null;
    assert.match((await upload(VIDEO)).error, /already verified by another/);
  });
});

describe("campaigns with a follower minimum", () => {
  for (const rule of [{ eligibility_type: "followers" }, { visibility_min_followers: 1000 }]) {
    it(`take clips from verified pages only (${Object.keys(rule)[0]})`, async () => {
      campaign = { ...campaign, ...rule };
      assert.match((await upload(REEL)).error, /has a follower minimum/);
      accounts = [{ user_id: "u1", platform: "instagram", handle: "@fan.page", verified: true }];
      assert.equal((await upload(REEL)).ok, true);
    });
  }
});

it("two links to the same post in one upload save one clip", async () => {
  await upload(REEL, "https://www.instagram.com/p/ABC123/", REEL);
  assert.equal(saved.length, 1);
});

it("a clipper can't queue the same post twice while it waits for review", async () => {
  duplicates = [{ id: "waiting" }];
  const res = await upload(REEL);
  assert.equal(res.ok, false);
  assert.match(res.error, /already been submitted/);
  assert.match(duplicateFilter, /and\(tracking_status\.eq\.pending_review,user_id\.eq\.u1\)/);
});

describe("a campaign that has reached its budget cap", () => {
  it("refuses the clip, ends the campaign, and says why", async () => {
    campaign = { ...campaign, budget_cap: 100 };
    committed = 100;
    const res = await upload(REEL);
    assert.equal(res.ok, false);
    assert.match(res.error, /This campaign has ended/);
    assert.equal(saved.length, 0);
    assert.equal(endedCalls.length, 1);
    assert.equal(endedCalls[0].id, "c1");
    assert.match(endedCalls[0].reason, /budget cap/);
  });

  it("still refuses when over the cap, even if ending it fails", async () => {
    campaign = { ...campaign, budget_cap: 100 };
    committed = 130.5;
    endFails = true;
    const res = await upload(REEL);
    assert.equal(res.ok, false);
    assert.match(res.error, /This campaign has ended/);
    assert.equal(saved.length, 0);
  });

  it("accepts a clip while there is budget left", async () => {
    campaign = { ...campaign, budget_cap: 100 };
    committed = 99.99;
    const res = await upload(REEL);
    assert.equal(res.ok, true, JSON.stringify(res));
    assert.equal(saved.length, 1);
    assert.equal(endedCalls.length, 0);
  });

  it("does not check spend at all when there is no cap", async () => {
    campaign = { ...campaign, budget_cap: null };
    const res = await upload(REEL);
    assert.equal(res.ok, true, JSON.stringify(res));
    assert.equal(spendChecks, 0);
  });

  it("fails closed when the spend can't be read", async () => {
    campaign = { ...campaign, budget_cap: 100 };
    committed = new Error("rpc down");
    const res = await upload(REEL);
    assert.equal(res.ok, false);
    assert.match(res.error, /couldn't check this campaign's budget/);
    assert.equal(saved.length, 0);
  });
});
