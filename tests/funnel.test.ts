import { it } from "node:test";
import assert from "node:assert/strict";
import { buildFunnel, cleanSource, stepRate } from "../lib/funnel.ts";

it("counts each step only for people in the cohort, split by source", () => {
  const cohort = ["a", "b", "c", "d"];
  const joined = new Set(["a", "b", "c", "x"]); // x signed up earlier: not in the cohort
  const clipped = new Set(["a", "c"]);
  const paid = new Set(["a"]);
  const source = new Map([["a", "instagram"], ["b", "instagram"], ["c", "discord.com"]]);

  const rows = buildFunnel(cohort, [joined, clipped, paid], source);

  assert.deepEqual(rows, [
    { source: "All", counts: [4, 3, 2, 1] },
    { source: "instagram", counts: [2, 2, 1, 1] },
    { source: "discord.com", counts: [1, 1, 1, 0] },
    { source: "unknown", counts: [1, 0, 0, 0] },
  ]);
});

it("step rate is relative to the previous step and safe on zero", () => {
  assert.equal(stepRate([4, 3, 0, 0], 1), "75%");
  assert.equal(stepRate([4, 3, 0, 0], 3), "—");
  assert.equal(stepRate([4, 3, 0, 0], 0), "");
});

it("cleanSource accepts plain tags and rejects anything else", () => {
  assert.equal(cleanSource("Instagram"), "instagram");
  assert.equal(cleanSource("www.youtube.com"), "youtube.com");
  assert.equal(cleanSource("<script>"), null);
  assert.equal(cleanSource(""), null);
  assert.equal(cleanSource("a".repeat(41)), null);
});
