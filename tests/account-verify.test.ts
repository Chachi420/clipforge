/**
 * Connecting and verifying social accounts, driven through the real server
 * actions. Only Supabase, YouTube, Apify and the admin email are faked; the
 * SQL itself (cooldown claim, unique index, ilike) is checked against a local
 * Postgres in the PR. Rows live in an in-memory social_accounts table.
 */
import * as nodeModule from "node:module";
import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";

const { registerHooks } = nodeModule as unknown as { registerHooks(h: object): void };
const STUBBED: Record<string, string[]> = {
  "next/cache": ["revalidatePath"],
  "next/navigation": ["redirect"],
  "./supabase/server": ["createClient"],
  "./supabase/service": ["createServiceClient"],
  "./youtube": ["extractYouTubeVideoId", "resolveVideoOwner", "resolveChannelHandle", "verifyYouTubeAccount"],
  "./apify": ["fetchProfile"],
  "./admin-email": ["notifyAccountVerification"],
};
registerHooks({
  resolve(spec: string, ctx: any, next: any) {
    if (!ctx.parentURL?.includes("/lib/")) return next(spec, ctx);
    if (spec in STUBBED) return { url: `stub:${spec}`, shortCircuit: true };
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

type Row = Record<string, any>;
let rows: Row[] = [];
let failUpdate: { code: string; message: string } | null = null;
let raceInsert = false; // simulate a double click: the row appears just before our insert
let dbIssuedCode: string | null = null; // migration 047: the database picks the code on insert
let codeCollisions = 0; // the database picked a code another account already has
let youtubeChecks = 0;
let apifyRuns = 0;
const ok = (bio: string) => ({ status: "ok", username: "me", bio, followers: 9, platformUserId: "17841" });
let profile: any = ok("hi CF-CODE01");
let lookedUp: string[] = [];

const unescape = (v: string) => v.replace(/\\(.)/g, "$1").toLowerCase();
function query(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  let op: "select" | "update" | "insert" = "select";
  let patch: Row = {};
  let max = Infinity;
  const q: any = {
    select: () => q,
    eq: (c: string, v: any) => (filters.push((r) => r[c] === v), q),
    neq: (c: string, v: any) => (filters.push((r) => r[c] !== v), q),
    ilike: (c: string, v: string) => (filters.push((r) => String(r[c]).toLowerCase() === unescape(v)), q),
    or: (expr: string) => {
      const [isNull, lt] = expr.split(",");
      const col = isNull.split(".")[0];
      const cutoff = lt.split(".lt.")[1];
      filters.push((r) => r[col] == null || r[col] < cutoff);
      return q;
    },
    order: () => q,
    limit: (n: number) => ((max = n), q),
    update: (p: Row) => ((op = "update"), (patch = p), q),
    insert: (r: Row) => ((op = "insert"), (patch = r), q),
    single: () => run().then((r: any) => ({ data: r.data?.[0] ?? null, error: r.error })),
    maybeSingle: () => q.single(),
    then: (ok: any, bad: any) => run().then(ok, bad),
  };
  async function run(): Promise<{ data: Row[] | null; error: any }> {
    if (table !== "social_accounts") return { data: [], error: null };
    if (op === "insert") {
      if (codeCollisions > 0) {
        codeCollisions -= 1;
        return { data: null, error: { code: "23505", message: 'duplicate key value violates unique constraint "social_accounts_verification_code_key"' } };
      }
      if (raceInsert) {
        raceInsert = false;
        rows.push({ ...patch, id: "raced", verification_code: "CF-FIRST1" });
      }
      const dup = rows.some((r) => r.user_id === patch.user_id && r.platform === patch.platform && r.handle === patch.handle);
      if (dup) return { data: null, error: { code: "23505", message: "duplicate key value" } };
      const row = { id: `a${rows.length + 1}`, bio_checked_at: null, ...patch, ...(dbIssuedCode ? { verification_code: dbIssuedCode } : {}) };
      rows.push(row);
      return { data: [row], error: null };
    }
    const hit = rows.filter((r) => filters.every((f) => f(r))).slice(0, max);
    if (op === "update") {
      if (failUpdate && "bio_checked_at" in patch) return { data: null, error: failUpdate };
      hit.forEach((r) => Object.assign(r, patch));
    }
    return { data: hit, error: null };
  }
  return q;
}

const client = (userId: string | null) => ({
  from: query,
  auth: { getUser: async () => ({ data: { user: userId ? { id: userId } : null } }) },
});

(globalThis as any).__fake = {
  revalidatePath: () => {},
  redirect: () => { throw new Error("redirected"); },
  createClient: () => client("u1"),
  createServiceClient: () => client(null),
  extractYouTubeVideoId: () => null,
  resolveVideoOwner: async () => null,
  verifyYouTubeAccount: async () => ((youtubeChecks += 1), { ok: true, channel: { subscribers: 5, channelId: "UC1" } }),
  fetchProfile: async (platform: string) => ((apifyRuns += 1), lookedUp.push(platform), profile),
  notifyAccountVerification: async () => {},
};
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://fake";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

const { connectSocialAccount, verifySocialAccount } = await import("../lib/actions.ts");
const { codeInBio } = await import("../lib/account-ownership.ts");
const MIN = 60_000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const account = (over: Row = {}): Row => ({
  id: "ig1", user_id: "u1", platform: "instagram", handle: "@me", verified: false,
  verification_code: "CF-CODE01", verification_requested_at: ago(10 * MIN), bio_checked_at: null, ...over,
});

beforeEach(() => {
  rows = [];
  failUpdate = null;
  raceInsert = false;
  dbIssuedCode = null;
  codeCollisions = 0;
  youtubeChecks = 0;
  apifyRuns = 0;
  profile = ok("hi CF-CODE01");
  lookedUp = [];
});

describe("connecting an account", () => {
  it("keeps the code when a pending account is added again, whatever the casing", async () => {
    rows = [account({ handle: "@Buttiememes", verification_code: "CF-KEEP01" })];
    const r = await connectSocialAccount("instagram", "instagram.com/buttiememes/");
    assert.deepEqual(r, { ok: true, data: { verificationCode: "CF-KEEP01" } });
    assert.equal(rows.length, 1);
  });

  it("answers a double click with the first row's code instead of a database error", async () => {
    raceInsert = true;
    const r = await connectSocialAccount("instagram", "@me");
    assert.deepEqual(r, { ok: true, data: { verificationCode: "CF-FIRST1" } });
  });

  it("stores new handles in one lowercase form", async () => {
    await connectSocialAccount("instagram", " @New.Name ");
    assert.equal(rows[0].handle, "@new.name");
  });
});

describe("verifying an account", () => {
  it("verifies when the code is in the bio", async () => {
    rows = [account()];
    assert.deepEqual(await verifySocialAccount("ig1"), { ok: true, data: { ok: true } });
    assert.equal(rows[0].verified, true);
  });

  it("refuses a handle another user already has verified, before any paid check", async () => {
    rows = [account(), account({ id: "other", user_id: "u2", handle: "@ME", verified: true })];
    const r: any = await verifySocialAccount("ig1");
    assert.equal(r.data.ok, false);
    assert.match(r.data.reason, /already verified by another/);
    assert.equal(apifyRuns, 0);
  });

  it("runs one bio check per cooldown, then tells the clipper how long to wait", async () => {
    rows = [account({ bio_checked_at: ago(10_000) })];
    const r: any = await verifySocialAccount("ig1");
    assert.equal(r.data.waiting, true);
    assert.ok(r.data.waitSeconds >= 30 && r.data.waitSeconds <= 35, String(r.data.waitSeconds));
    assert.equal(apifyRuns, 0);
  });

  it("runs the check without a cooldown only when migration 034 hasn't run", async () => {
    rows = [account()];
    failUpdate = { code: "PGRST204", message: "Could not find the 'bio_checked_at' column" };
    assert.deepEqual(await verifySocialAccount("ig1"), { ok: true, data: { ok: true } });
    assert.equal(apifyRuns, 1);
  });

  it("does not run a paid check when the cooldown can't be recorded for another reason", async () => {
    rows = [account()];
    failUpdate = { code: "57014", message: "canceling statement due to statement timeout" };
    const r: any = await verifySocialAccount("ig1");
    assert.equal(r.data.ok, false);
    assert.equal(apifyRuns, 0);
  });
});

describe("one paid check at a time", () => {
  it("refuses a second check while one is still running, without paying again", async () => {
    rows = [account({ bio_checked_at: new Date(Date.now() + 4 * MIN).toISOString() })];
    const r: any = ((await verifySocialAccount("ig1")) as any).data;
    assert.equal(r.waiting, true);
    assert.match(r.reason, /already running/);
    assert.equal(apifyRuns, 0);
  });

  it("starts the cooldown when the check ends, not when it started", async () => {
    rows = [account()];
    profile = ok("no code");
    await verifySocialAccount("ig1");
    const stamp = new Date(rows[0].bio_checked_at).getTime();
    assert.ok(Math.abs(stamp - Date.now()) < 5_000, "hold released to now");
  });
});

describe("telling the clipper why a check failed", () => {
  const reasonFor = async () => ((await verifySocialAccount("ig1")) as any).data;

  it("says the handle doesn't exist when Instagram has no such profile", async () => {
    rows = [account()];
    profile = { status: "not_found" };
    const r = await reasonFor();
    assert.equal(r.ok, false);
    assert.match(r.reason, /couldn't find @me on Instagram/);
  });

  it("blames our checker, not the clipper, when the scrape fails", async () => {
    rows = [account()];
    profile = { status: "unavailable", failure: "credit" };
    const r = await reasonFor();
    assert.match(r.reason, /on our side/);
    assert.equal(rows[0].verified, false);
  });

  it("says the bio was read but the code is missing", async () => {
    rows = [account()];
    profile = ok("just memes");
    const r = await reasonFor();
    assert.match(r.reason, /isn't in it yet/);
  });
});

describe("TikTok accounts", () => {
  it("are checked automatically, storing TikTok's numeric account id", async () => {
    rows = [account({ platform: "tiktok" })];
    assert.deepEqual(await verifySocialAccount("ig1"), { ok: true, data: { ok: true } });
    assert.deepEqual(lookedUp, ["tiktok"]);
    assert.equal(rows[0].platform_user_id, "17841");
  });

  it("explain that TikTok only shows the bio next to a public video", async () => {
    rows = [account({ platform: "tiktok" })];
    profile = { status: "empty" };
    const r: any = ((await verifySocialAccount("ig1")) as any).data;
    assert.match(r.reason, /at least one video/);
  });

  it("leave X to manual review", async () => {
    rows = [account({ platform: "x" })];
    const r: any = ((await verifySocialAccount("ig1")) as any).data;
    assert.equal(r.manual, true);
    assert.equal(apifyRuns, 0);
  });
});

describe("matching the code in a bio", () => {
  it("finds the code anywhere in the bio, any casing", () => {
    assert.equal(codeInBio("memes daily 😂 cf-v5csrf dm for promo", "CF-V5CSRF"), true);
  });

  it("ignores spaces, smart dashes and full-width letters typed on a phone", () => {
    for (const typed of ["CF V5CSRF", "CF–V5CSRF", "CF—V5CSRF", "cfv5csrf", "ＣＦ-Ｖ5ＣＳＲＦ"]) {
      assert.equal(codeInBio(`memes ${typed} promo`, "CF-V5CSRF"), true, typed);
    }
  });

  it("rejects a bio with only part of the code", () => {
    assert.equal(codeInBio("CF-V5CSR", "CF-V5CSRF"), false);
  });
});

describe("only a code Wondeed issued can verify an account (#151)", () => {
  it("returns the code the database stored, not one made in the app", async () => {
    dbIssuedCode = "CF-DBISS1";
    const r = await connectSocialAccount("instagram", "@fresh");
    assert.deepEqual(r, { ok: true, data: { verificationCode: "CF-DBISS1" } });
  });

  it("tries once more when the database picked a code another account already has", async () => {
    dbIssuedCode = "CF-SECND2";
    codeCollisions = 1;
    const r = await connectSocialAccount("instagram", "@unlucky");
    assert.deepEqual(r, { ok: true, data: { verificationCode: "CF-SECND2" } });
  });

  for (const bad of ["", "-", "--", "CF-", "CF-ABC", "CF-ABCDEFG", "XX-ABCDEF", "cf abc def"]) {
    it(`refuses the stored code ${JSON.stringify(bad)} before any paid check`, async () => {
      rows = [account({ verification_code: bad })];
      const r: any = await verifySocialAccount("ig1");
      assert.equal(r.ok, true, "the action itself answers");
      assert.equal(r.data.ok, false);
      assert.equal(r.data.manual, true);
      assert.match(r.data.reason, /verification code isn't valid/);
      assert.equal(apifyRuns, 0);
      assert.equal(rows[0].verified, false);
    });
  }

  it("refuses a malformed code on YouTube too, without calling the API", async () => {
    rows = [account({ id: "yt1", platform: "youtube", handle: "@me", verification_code: "" })];
    const r: any = await verifySocialAccount("yt1");
    assert.equal(r.data.ok, false);
    assert.equal(youtubeChecks, 0);
  });

  it("only matches whole issued codes", () => {
    assert.equal(codeInBio("any bio at all", ""), false);
    assert.equal(codeInBio("any bio at all", "---"), false);
    assert.equal(codeInBio("lucf andrew", "CF-AND"), false);
  });
});
