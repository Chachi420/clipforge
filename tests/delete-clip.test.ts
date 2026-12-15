/** Deleting a clip, through the real deleteClip action: never one that is part of a payout. */
import * as nodeModule from "node:module";
import { it } from "node:test";
import assert from "node:assert/strict";

const { registerHooks } = nodeModule as unknown as { registerHooks(h: object): void };
const STUBBED: Record<string, string[]> = {
  "next/cache": ["revalidatePath"],
  "next/navigation": ["redirect"],
  "@vercel/functions": ["waitUntil"],
  "./supabase/server": ["createClient"],
  "./supabase/service": ["createServiceClient"],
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
    const source = STUBBED[url.slice(5)].map((n) => `export const ${n} = (...a) => globalThis.__fake.${n}?.(...a);`).join("\n");
    return { format: "module", source, shortCircuit: true };
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://localhost";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test";

let clip: Record<string, unknown>;
let deleted: number;
/** The database keeps the row: something changed since it was read. */
let keptBack: boolean;
function from() {
  let deleting = false;
  const q: any = {
    select: () => q,
    eq: () => q,
    delete: () => ((deleting = true), q),
    single: async () => ({ data: clip, error: null }),
    then: (ok: any) => {
      if (deleting && !keptBack) deleted += 1;
      return Promise.resolve({ data: keptBack ? [] : [{ id: "c1" }], error: null }).then(ok);
    },
  };
  return q;
}
(globalThis as any).__fake = { createClient: () => ({ from, auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }) };
const { deleteClip } = await import("../lib/actions.ts");

const tryDelete = async (over: object, kept = false) => {
  clip = { id: "c1", tracking_status: "not_tracking", payout: 0, paid_views: null, ...over };
  deleted = 0;
  keptBack = kept;
  return (await deleteClip("c1")) as any;
};

it("deletes a clip that never earned", async () => {
  assert.equal((await tryDelete({})).ok, true);
  assert.equal((await tryDelete({ tracking_status: "pending_review" })).ok, true);
  assert.equal(deleted, 1);
});
it("refuses one that is part of a payout, or is being tracked", async () => {
  for (const over of [{ payout: 12.5 }, { paid_views: 40_000 }, { tracking_status: "tracking" }, { tracking_status: "flagged" }]) {
    assert.equal((await tryDelete(over)).ok, false, JSON.stringify(over));
    assert.equal(deleted, 0);
  }
});
it("doesn't claim a delete the database refused", async () => {
  assert.match((await tryDelete({}, true)).error, /can't be deleted any more/);
});
