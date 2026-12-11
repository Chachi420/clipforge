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
  "./youtube": ["extractYouTubeVideoId", "resolveVideoOwner", "verifyYouTubeAccount"],
  "./apify": ["fetchInstagramProfile"],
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
let apifyRuns = 0;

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
      if (raceInsert) {
        raceInsert = false;
        rows.push({ ...patch, id: "raced", verification_code: "CF-FIRST1" });
      }
      const dup = rows.some((r) => r.user_id === patch.user_id && r.platform === patch.platform && r.handle === patch.handle);
      if (dup) return { data: null, error: { code: "23505", message: "duplicate key value" } };
      const row = { id: `a${rows.length + 1}`, bio_checked_at: null, ...patch };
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
  verifyYouTubeAccount: async () => ({ ok: true, channel: { subscribers: 5, channelId: "UC1" } }),
  fetchInstagramProfile: async () => ((apifyRuns += 1), { username: "me", bio: "hi CF-CODE01", followers: 9 }),
  notifyAccountVerification: async () => {},
};
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://fake";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

const { connectSocialAccount, verifySocialAccount } = await import("../lib/actions.ts");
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
  apifyRuns = 0;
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
