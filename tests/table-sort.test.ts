/**
 * Column sorting for the admin tables: the pure half of
 * components/admin/SortableTable.tsx.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { firstDir, nextSort, sortRows } from "../lib/table-sort.ts";

type Row = { name: string | null; n: number | null };
const rows: Row[] = [
  { name: "bob", n: 10 },
  { name: null, n: null },
  { name: "Alice", n: 2 },
  { name: "carl", n: 100 },
];
const byName = (r: Row) => r.name;
const byN = (r: Row) => r.n;

describe("sortRows", () => {
  it("sorts numbers as numbers, not text", () => {
    assert.deepEqual(sortRows(rows, byN, "asc").map((r) => r.n), [2, 10, 100, null]);
    assert.deepEqual(sortRows(rows, byN, "desc").map((r) => r.n), [100, 10, 2, null]);
  });

  it("sorts text ignoring case", () => {
    assert.deepEqual(sortRows(rows, byName, "asc").map((r) => r.name), ["Alice", "bob", "carl", null]);
  });

  it("keeps empty values last in both directions", () => {
    const withBlank = [...rows, { name: "", n: 5 }];
    for (const dir of ["asc", "desc"] as const) {
      const tail = sortRows(withBlank, byName, dir).slice(-2).map((r) => r.name);
      assert.ok(tail.every((v) => v === null || v === ""), `${dir}: ${tail}`);
    }
  });

  it("treats the \"—\" placeholder as empty, so it sorts last", () => {
    const d = [{ s: "—" }, { s: "bob" }, { s: "Alice" }];
    assert.deepEqual(sortRows(d, (r) => r.s, "asc").map((r) => r.s), ["Alice", "bob", "—"]);
    assert.deepEqual(sortRows(d, (r) => r.s, "desc").map((r) => r.s), ["bob", "Alice", "—"]);
  });

  it("sorts ISO dates in time order", () => {
    const d = [{ at: "2026-12-01" }, { at: "2025-01-30" }, { at: "2026-02-10" }];
    assert.deepEqual(sortRows(d, (r) => r.at, "asc").map((r) => r.at), ["2025-01-30", "2026-02-10", "2026-12-01"]);
  });

  it("compares numbers inside text naturally", () => {
    const d = [{ s: "clip 10" }, { s: "clip 9" }];
    assert.deepEqual(sortRows(d, (r) => r.s, "asc").map((r) => r.s), ["clip 9", "clip 10"]);
  });

  it("returns a new array and leaves the input alone", () => {
    const before = rows.map((r) => r.n);
    const out = sortRows(rows, byN, "desc");
    assert.notEqual(out, rows);
    assert.deepEqual(rows.map((r) => r.n), before);
  });
});

describe("nextSort (header clicks)", () => {
  it("first click: numbers and dates biggest/newest first, text A to Z", () => {
    assert.equal(firstDir(42), "desc");
    assert.equal(firstDir("2026-12-20"), "desc");
    assert.equal(firstDir("2026-12-20 14:05"), "desc");
    assert.equal(firstDir("Alice"), "asc");
    assert.equal(firstDir(undefined), "asc");
  });

  it("clicking the sorted column flips it; a new column starts fresh", () => {
    const s1 = nextSort(null, "views", 10);
    assert.deepEqual(s1, { key: "views", dir: "desc" });
    const s2 = nextSort(s1, "views", 10);
    assert.deepEqual(s2, { key: "views", dir: "asc" });
    assert.deepEqual(nextSort(s2, "name", "bob"), { key: "name", dir: "asc" });
  });
});
