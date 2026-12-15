/** Pressing Request sends money only to the payout method the page showed. */
import * as nodeModule from "node:module";
import { beforeEach, it } from "node:test";
import assert from "node:assert/strict";

const { registerHooks } = nodeModule as unknown as { registerHooks(h: object): void };
const STUBBED: Record<string, string[]> = {
  "next/cache": ["revalidatePath"],
  "next/navigation": ["redirect"],
  "@/lib/supabase/server": ["createClient"],
  "@/lib/supabase/service": ["createServiceClient"],
  "@/lib/admin-email": ["notifyPayoutsReady"],
  "./payout-owed": ["loadOwed"],
  "./campaign-limits": ["enforceLimits"],
  "./flow-log": ["tracked"],
};
registerHooks({
  resolve(spec: string, ctx: any, next: any) {
    if (!ctx.parentURL?.includes("/lib/")) return next(spec, ctx);
    if (spec in STUBBED) return { url: `stub:${spec}`, shortCircuit: true };
    if (spec.startsWith("@/")) return next(new URL(`../${spec.slice(2)}.ts`, import.meta.url).href, ctx);
    if (spec.startsWith(".") && !spec.endsWith(".ts")) return next(`${spec}.ts`, ctx);
    return next(spec, ctx);
  },
  load(url: string, ctx: any, next: any) {
    if (!url.startsWith("stub:")) return next(url, ctx);
    const source = STUBBED[url.slice(5)].map((n) => `export const ${n} = (...a) => globalThis.__fake.${n}(...a);`).join("\n");
    return { format: "module", source, shortCircuit: true };
  },
});

let requested: any[];
let told: any[];
/** Answers both the new rows and the last address. */
let payoutRows: any[];
/** The payout method the clipper has saved. */
let saved: { id: string; type: string; identifier: string };
const answer = (data: unknown) => {
  const q: any = { then: (ok: any) => Promise.resolve({ data, error: null }).then(ok) };
  for (const m of ["select", "eq", "in", "not", "order", "limit", "single"]) q[m] = () => q;
  return q;
};
(globalThis as any).__fake = {
  revalidatePath: () => {},
  createClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }),
  createServiceClient: () => ({
    from: (table: string) =>
      answer(table === "payment_methods" ? [saved] : table === "profiles" ? { status: "active" } : table === "payouts" ? payoutRows : []),
    rpc: async (_name: string, args: unknown) => (requested.push(args), { data: ["p1"], error: null }),
  }),
  notifyPayoutsReady: async (notice: any) => told.push(notice),
  loadOwed: async () => ({ total: 12, lines: [], clips: [] }),
  enforceLimits: async () => ({ errors: [] }),
  /** Flow logging is not under test here: just run the action. */
  tracked: async (_flow: string, run: () => unknown) => run(),
};
const { requestPayout } = await import("../lib/payout-actions.ts");
const row = (address: string) => ({ id: "p1", address, payout_cycles: { id: "y1", campaigns: { name: "C" } } });
beforeEach(() => {
  requested = [];
  told = [];
  payoutRows = [row("kiri@okbank")];
  saved = { id: "now", type: "upi", identifier: "kiri@okbank" };
});

it("requests to the method that was shown", async () => {
  assert.equal((await requestPayout("now")).ok, true);
  assert.equal(requested[0].p_address, "kiri@okbank");
});

it("requests nothing when the method changed since", async () => {
  const r: any = await requestPayout("before");
  assert.match(r.error, /nothing was requested/);
  assert.equal(requested.length, 0);
});

it("still works from a Discord message sent before buttons named the method", async () => {
  assert.equal((await requestPayout()).ok, true);
});

it("warns the admin when the last payout went to another address", async () => {
  await requestPayout("now");
  assert.doesNotMatch(told[0].cycleLabel, /NEW PAYOUT ADDRESS/);
  payoutRows = [row("someone@else")];
  await requestPayout("now");
  assert.match(told[1].cycleLabel, /NEW PAYOUT ADDRESS/);
});

it("refuses a saved address that could not receive the money", async () => {
  saved = { id: "now", type: "paypal", identifier: "kiri@okicici" };
  const r: any = await requestPayout("now");
  assert.match(r.error, /isn't valid/);
  assert.equal(requested.length, 0);
  assert.equal(told.length, 0);
});
