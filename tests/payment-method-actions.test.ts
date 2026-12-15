/**
 * Adding, switching and removing payout methods through the real actions,
 * against a fake table that can fail. What matters: money never ends up going
 * to a method the clipper didn't choose.
 */
import * as nodeModule from "node:module";
import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";

const { registerHooks } = nodeModule as unknown as { registerHooks(h: object): void };
const STUBBED: Record<string, string[]> = {
  "next/cache": ["revalidatePath"],
  "next/navigation": ["redirect"],
  "@vercel/functions": ["waitUntil"],
  "./supabase/server": ["createClient"],
  "./supabase/service": ["createServiceClient"],
  "./admin-internal": ["insertNotificationInternal"],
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

type Row = Record<string, any>;
let rows: Row[];
/** Fails the nth write (1-based) or every read. */
let failWrite: number;
let failRead: boolean;
let writes: number;
let notices: string[][];
let noticeFails: boolean;

function table() {
  const filters: ((r: Row) => boolean)[] = [];
  const order: [string, boolean][] = [];
  let op: { kind: "select" | "insert" | "update" | "delete"; value?: Row } = { kind: "select" };
  const run = () => {
    const error = { message: "connection reset by 10.0.0.3" };
    if (op.kind === "select" ? failRead : ++writes === failWrite) return { data: null, error };
    if (op.kind === "insert") {
      const same = (r: Row) => r.type === op.value!.type && r.identifier.toLowerCase() === op.value!.identifier.toLowerCase();
      // The unique index from migration 039.
      if (rows.some((r) => r.user_id === "u1" && same(r))) return { data: null, error: { code: "23505", message: "duplicate key" } };
      const added = { id: `new${rows.length}`, created_at: `2026-12-${20 + rows.length}`, ...op.value };
      rows = [...rows, added];
      return { data: [added], error: null };
    }
    const hit = (r: Row) => filters.every((f) => f(r));
    const matched = rows.filter(hit);
    if (op.kind === "update") rows = rows.map((r) => (hit(r) ? { ...r, ...op.value } : r));
    if (op.kind === "delete") rows = rows.filter((r) => !hit(r));
    const sorted = [...matched].sort((a, b) => {
      for (const [col, asc] of order) if (a[col] !== b[col]) return (a[col] > b[col] ? 1 : -1) * (asc ? 1 : -1);
      return 0;
    });
    return { data: sorted, error: null };
  };
  const q: any = {
    select: () => q,
    insert: (value: Row) => ((op = { kind: "insert", value }), q),
    update: (value: Row) => ((op = { kind: "update", value }), q),
    delete: () => ((op = { kind: "delete" }), q),
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
    neq: (c: string, v: unknown) => (filters.push((r) => r[c] !== v), q),
    order: (c: string, o?: { ascending?: boolean }) => (order.push([c, o?.ascending ?? true]), q),
    limit: () => q,
    single: async () => {
      const { data, error } = run();
      return { data: data?.[0] ?? null, error };
    },
    then: (ok: any, bad: any) => Promise.resolve().then(run).then(ok, bad),
  };
  return q;
}

/** set_default_payout_method (migration 039): one statement, own rows only. */
async function switchDefault(_name: string, { p_method }: { p_method: string }) {
  if (++writes === failWrite) return { data: null, error: { message: "connection reset by 10.0.0.3" } };
  const chosen = rows.find((r) => r.id === p_method && r.user_id === "u1");
  if (!chosen) return { data: [], error: null };
  rows = rows.map((r) => (r.user_id === "u1" ? { ...r, is_default: r.id === p_method } : r));
  return { data: [{ type: chosen.type, identifier: chosen.identifier }], error: null };
}

(globalThis as any).__fake = {
  revalidatePath: () => {},
  createClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) }, from: table, rpc: switchDefault }),
  insertNotificationInternal: async (...args: string[]) => {
    if (noticeFails) throw new Error("no service key");
    notices.push(args);
  },
};

const { addPaymentMethod, deletePaymentMethod, setDefaultPaymentMethod } = await import("../lib/actions.ts");

const method = (id: string, is_default: boolean, created_at: string, user_id = "u1"): Row => ({
  id, user_id, type: "upi", identifier: `${id}@okbank`, is_default, created_at,
});
/** The method lib/payout-methods.ts would send money to. */
const destination = () =>
  [...rows].filter((r) => r.user_id === "u1").sort((a, b) =>
    Number(b.is_default) - Number(a.is_default) || (a.created_at < b.created_at ? 1 : -1))[0]?.id;
const errorOf = (r: any): string => (assert.equal(r.ok, false), r.error);

beforeEach(() => {
  rows = [method("old", true, "2026-12-01"), method("new", false, "2026-12-10"), method("theirs", true, "2026-12-02", "u2")];
  failWrite = 0;
  failRead = false;
  writes = 0;
  notices = [];
  noticeFails = false;
});

describe("setDefaultPaymentMethod", () => {
  it("moves the default and leaves other people's alone", async () => {
    assert.equal((await setDefaultPaymentMethod("new")).ok, true);
    assert.deepEqual(rows.filter((r) => r.is_default).map((r) => r.id), ["new", "theirs"]);
  });

  it("changes nothing when the first write fails", async () => {
    failWrite = 1;
    errorOf(await setDefaultPaymentMethod("new"));
    assert.equal(destination(), "old");
  });

  it("tells the owner, with the address masked", async () => {
    await setDefaultPaymentMethod("new");
    assert.equal(notices.length, 1);
    assert.match(notices[0][3], /UPI, ne\*\*\*@okbank\. If this wasn't you/);
  });

  it("still switches when the notice can't be sent", async () => {
    noticeFails = true;
    assert.equal((await setDefaultPaymentMethod("new")).ok, true);
    assert.equal(destination(), "new");
  });

  it("changes nothing for a method that isn't theirs or is gone", async () => {
    for (const id of ["theirs", "gone"]) {
      errorOf(await setDefaultPaymentMethod(id));
      assert.equal(destination(), "old");
    }
  });
});

describe("addPaymentMethod", () => {
  it("makes the first method the default", async () => {
    rows = [];
    await addPaymentMethod("upi", "kiri@okbank");
    assert.equal(rows[0].is_default, true);
    assert.equal(notices.length, 1);
  });

  it("never moves the money by itself, even when no method is marked default", async () => {
    rows = [method("a", false, "2026-12-01"), method("b", false, "2026-12-05")];
    assert.equal(destination(), "b");
    const added: any = await addPaymentMethod("upi", "kiri@okbank");
    assert.equal(destination(), "b");
    assert.ok(rows.some((r) => r.id === added.data.id));
    assert.equal(notices.length, 0);
  });

  it("adds nothing when the saved methods can't be read", async () => {
    failRead = true;
    errorOf(await addPaymentMethod("upi", "kiri@okbank"));
    assert.equal(rows.length, 3);
  });

  it("refuses one that is already saved, ignoring case", async () => {
    assert.match(errorOf(await addPaymentMethod("upi", " OLD@okbank ")), /already/);
    assert.equal(rows.length, 3);
  });

  it("allows the same wallet for USDT and USDC", async () => {
    const wallet = `0x${"a".repeat(40)}`;
    assert.equal((await addPaymentMethod("usdt_eth", wallet)).ok, true);
    assert.equal((await addPaymentMethod("usdc_eth", wallet)).ok, true);
  });

  it("refuses addresses that can't work", async () => {
    const bad: [any, any][] = [
      ["upi", "kiri@gmail.com"], ["upi", "kiri"], ["upi", "a b@okbank"], ["upi", "a@b@okbank"],
      ["paypal", "kiri@okbank"], ["paypal", "a`b@x.com"], ["usdt_eth", "0x123"], ["bitcoin", "abc"], ["upi", { a: 1 }], ["upi", ""],
      ["paypal", `${"a".repeat(250)}@x.com`],
    ];
    for (const [type, id] of bad) errorOf(await addPaymentMethod(type, id));
    assert.equal(rows.length, 3);
  });

  it("accepts real UPI IDs", async () => {
    for (const id of ["9876543210@ptyes", "first.last-1@okhdfcbank", "some_one@ybl"]) {
      assert.equal((await addPaymentMethod("upi", id)).ok, true, id);
    }
  });
});

describe("deletePaymentMethod", () => {
  it("removes only their own", async () => {
    await deletePaymentMethod("old");
    await deletePaymentMethod("theirs");
    assert.deepEqual(rows.map((r) => r.id), ["new", "theirs"]);
  });
});

it("never shows a database error", async () => {
  failWrite = 1;
  for (const act of [() => setDefaultPaymentMethod("new"), () => addPaymentMethod("upi", "x1@okbank"), () => deletePaymentMethod("old")]) {
    writes = 0;
    assert.doesNotMatch(errorOf(await act()), /10\.0\.0\.3/);
  }
});
