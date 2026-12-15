/** Join rules through the real joinCampaign action: average views, and failed reads. */
import * as nodeModule from "node:module";
import { it } from "node:test";
import assert from "node:assert/strict";

const { registerHooks } = nodeModule as unknown as { registerHooks(h: object): void };
const STUBBED: Record<string, string> = {
  "next/cache": "revalidatePath",
  "./supabase/server": "createClient",
  "./supabase/service": "createServiceClient",
  "./brand-actions": "requireBrand",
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
    const n = STUBBED[url.slice(5)];
    return { format: "module", source: `export const ${n} = (...a) => globalThis.__fake.${n}(...a);`, shortCircuit: true };
  },
});

let clipStatus = "pending_review";
let broken = "";
let rule: object = { eligibility_type: "engagement", min_avg_views: 10_000 };
const failed = { data: null, error: { message: "down" } };
function query(table: string) {
  const eq: [string, any][] = [];
  let ids: string[] = [];
  const run = () => {
    if (table === "campaigns") return [{ id: "c1", status: "active", days_left: 5, ...rule }];
    if (table === "clips") return [{ id: "viral", user_id: "u1", tracking_status: clipStatus }].filter((r: any) => eq.every(([c, v]) => r[c] === v));
    if (table === "clip_metric_snapshots") return ids.map((id) => ({ clip_id: id, views: 5_000_000 }));
    return [];
  };
  const q: any = {
    select: () => q, order: () => q, update: () => q, upsert: () => q,
    eq: (c: string, v: any) => (eq.push([c, v]), q),
    in: (_c: string, v: string[]) => ((ids = v), q),
    single: async () => (table === broken ? failed : { data: run()[0] ?? null, error: null }),
    maybeSingle: async () => (table === broken ? failed : { data: run()[0] ?? null, error: null }),
    then: (ok: any) => Promise.resolve(table === broken ? failed : { data: run(), error: null }).then(ok),
  };
  return q;
}
const db = { from: query, auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } };
(globalThis as any).__fake = { revalidatePath: () => {}, createClient: () => db, createServiceClient: () => db };

const { joinCampaign } = await import("../lib/eligibility.ts");

it("an unapproved clip doesn't count toward a campaign's average views", async () => {
  const res = (await joinCampaign("c1")) as any;
  assert.equal(res.ok, false);
  assert.match(res.error, /average views per clip/);
});

it("an approved clip does", async () => {
  clipStatus = "tracking";
  assert.equal(((await joinCampaign("c1")) as any).ok, true);
});

// "You don't qualify" must never be the answer to a read that failed.
for (const [table, terms] of [
  ["campaigns", {}],
  ["clips", { eligibility_type: "engagement", min_avg_views: 1 }],
  ["clip_metric_snapshots", { eligibility_type: "engagement", min_avg_views: 1 }],
  ["social_accounts", { eligibility_type: "followers", min_followers: 5_000 }],
  ["social_accounts", { eligibility_type: "open", visibility_min_followers: 5_000 }],
  ["campaign_invites", { eligibility_type: "invite_only" }],
] as const) {
  it(`says it couldn't check when ${table} can't be read (${Object.keys(terms).at(-1) ?? "campaign"})`, async () => {
    broken = table;
    rule = terms;
    const res = (await joinCampaign("c1")) as any;
    assert.equal(res.ok, false);
    assert.match(res.error, /couldn't check this campaign/);
  });
}
