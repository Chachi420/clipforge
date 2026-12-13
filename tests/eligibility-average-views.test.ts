/** A campaign's average-views rule, through the real joinCampaign action. */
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
function query(table: string) {
  const eq: [string, any][] = [];
  let ids: string[] = [];
  const run = () => {
    if (table === "campaigns") return [{ id: "c1", status: "active", days_left: 5, eligibility_type: "engagement", min_avg_views: 10_000 }];
    if (table === "clips") return [{ id: "viral", user_id: "u1", tracking_status: clipStatus }].filter((r: any) => eq.every(([c, v]) => r[c] === v));
    if (table === "clip_metric_snapshots") return ids.map((id) => ({ clip_id: id, views: 5_000_000 }));
    return [];
  };
  const q: any = {
    select: () => q, order: () => q, update: () => q, upsert: () => q,
    eq: (c: string, v: any) => (eq.push([c, v]), q),
    in: (_c: string, v: string[]) => ((ids = v), q),
    single: async () => ({ data: run()[0] ?? null, error: null }),
    then: (ok: any) => Promise.resolve({ data: run(), error: null }).then(ok),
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
