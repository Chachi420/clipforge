import { test } from "node:test";
import assert from "node:assert/strict";
import { failingFlows, type FlowRow } from "../lib/failing-flows.ts";

const NOW = Date.parse("2026-12-13T12:00:00Z");
const row = (flow: FlowRow["flow"], kind: FlowRow["kind"], hoursAgo: number, detail: string | null = null): FlowRow =>
  ({ flow, kind, detail, created_at: new Date(NOW - hoursAgo * 3_600_000).toISOString() });

test("a working Google sign-in does not hide a broken Discord one", () => {
  const rows = [row("sign_in", "system", 5, "discord"), row("sign_in", "ok", 1, "google")];
  assert.deepEqual(failingFlows(rows, NOW), ["sign_in:discord"]);
});

test("a later success clears the failure, an earlier one does not", () => {
  assert.deepEqual(failingFlows([row("upload", "system", 3), row("upload", "ok", 1)], NOW), []);
  assert.deepEqual(failingFlows([row("upload", "ok", 3), row("upload", "system", 1)], NOW), ["upload"]);
});

test("user mistakes and page crashes are not incidents; Apify failures expire", () => {
  assert.deepEqual(failingFlows([row("upload", "user", 1), row("page_error", "system", 1), row("apify", "system", 3, "instagram")], NOW), []);
  assert.deepEqual(failingFlows([row("apify", "system", 1, "instagram")], NOW), ["apify:instagram"]);
});

test("a sign-in that records its source still clears that provider's failure", () => {
  const rows = [row("sign_in", "system", 3, "google"), row("sign_in", "ok", 1, "google from instagram")];
  assert.deepEqual(failingFlows(rows, NOW), []);
});
