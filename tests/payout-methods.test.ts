/**
 * Which payment method each clipper's payout is sent to
 * (lib/payout-methods.ts). The fake table API applies eq / order / limit the
 * way the real one does, so the expected rows are hand-picked.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { loadPayoutMethods } from "../lib/payout-methods.ts";

interface Row {
  id: string;
  user_id: string;
  type: string;
  identifier: string;
  is_default: boolean;
  created_at: string;
}

function fakeDb(table: Row[], failFor?: string) {
  const stats = { rowsReturned: 0 };
  const from = () => {
    let rows = [...table];
    let user = "";
    const orders: [keyof Row, boolean][] = [];
    const q = {
      select: () => q,
      eq: (_col: string, value: string) => {
        user = value;
        rows = rows.filter((r) => r.user_id === value);
        return q;
      },
      order: (col: keyof Row, opts: { ascending: boolean }) => {
        orders.push([col, opts.ascending]);
        return q;
      },
      limit: async (n: number) => {
        if (user === failFor) return { data: null, error: { message: "boom" } };
        rows.sort((a, b) => {
          for (const [col, asc] of orders) {
            if (a[col] === b[col]) continue;
            return (a[col] > b[col] ? 1 : -1) * (asc ? 1 : -1);
          }
          return 0;
        });
        const data = rows.slice(0, n);
        stats.rowsReturned += data.length;
        return { data, error: null };
      },
    };
    return q;
  };
  return { db: { from }, stats };
}

const row = (id: string, user_id: string, identifier: string, is_default: boolean, day: string): Row => ({
  id,
  user_id,
  type: "paypal",
  identifier,
  is_default,
  created_at: `2026-11-${day}T00:00:00.000Z`,
});

describe("loadPayoutMethods", () => {
  it("takes the default method, else the newest, and skips users with none", async () => {
    const { db } = fakeDb([
      row("1", "u1", "old-default", true, "01"),
      row("2", "u1", "newer-not-default", false, "09"),
      row("3", "u2", "older", false, "01"),
      row("4", "u2", "newest", false, "05"),
    ]);
    const out = await loadPayoutMethods(db, ["u1", "u2", "u3"]);
    assert.deepEqual([...out], [
      ["u1", { method: "paypal", address: "old-default" }],
      ["u2", { method: "paypal", address: "newest" }],
    ]);
  });

  it("reads one row per clipper however many a clipper has saved", async () => {
    const flood = Array.from({ length: 5000 }, (_, i) => row(`f${i}`, "spam", `x${i}`, false, "02"));
    const { db, stats } = fakeDb([...flood, row("1", "u1", "mine", false, "01")]);
    const out = await loadPayoutMethods(db, ["spam", "u1"]);
    assert.equal(stats.rowsReturned, 2);
    assert.equal(out.get("u1")?.address, "mine");
  });

  it("rejects when a read fails", async () => {
    const { db } = fakeDb([], "u1");
    await assert.rejects(loadPayoutMethods(db, ["u1"]), /payment methods fetch failed: boom/);
  });
});
