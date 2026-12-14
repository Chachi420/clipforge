/** What a support request becomes, and who hears about it, when an admin acts on it. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { planUpdate, statusLabel } from "../lib/feedback.ts";

const help = { status: "new", category: "other" } as const;
const idea = { status: "new", category: "feature" } as const;

describe("planUpdate", () => {
  it("notifies about a reply that doesn't change the status", () => {
    assert.deepEqual(planUpdate(help, "new", " Looking now. "), {
      patch: { status: "new", admin_note: "Looking now." },
      notice: "Support replied to you",
    });
  });
  it("keeps the last reply when moving on without a new one", () => {
    for (const note of [undefined, "", "   "]) {
      assert.deepEqual(planUpdate({ ...help, status: "planned" }, "done", note).patch, { status: "done" });
    }
  });
  it("says what happened to a request", () => {
    assert.equal(planUpdate(help, "planned").notice, "We're working on your support request");
    assert.equal(planUpdate(help, "done").notice, "Your support request is resolved");
    assert.equal(planUpdate(help, "closed").notice, "Your support request is closed");
  });
  it("doesn't promise an idea is being worked on", () => {
    assert.equal(planUpdate(idea, "planned").notice, "Your idea is planned");
    assert.equal(planUpdate(idea, "done").notice, "Your idea shipped");
  });
  it("stays quiet on a reopen or a repeat, unless there is a reply", () => {
    assert.equal(planUpdate({ ...help, status: "closed" }, "new").notice, null);
    assert.equal(planUpdate({ ...help, status: "done" }, "done").notice, null);
    assert.equal(planUpdate({ ...help, status: "closed" }, "new", "Reopened for you.").notice, "Support replied to you");
  });
});

it("names a status by what was sent", () => {
  assert.equal(statusLabel("planned", "other"), "In progress");
  assert.equal(statusLabel("done", "bug"), "Resolved");
  assert.equal(statusLabel("planned", "improvement"), "Planned");
  assert.equal(statusLabel("done", "feature"), "Shipped");
});

it("sends old feedback links to a support page that exists", async () => {
  const config = createRequire(import.meta.url)("../next.config.js");
  const rule = (await config.redirects()).find((r: { source: string }) => r.source.endsWith("/feedback"));
  assert.equal(rule.source, "/:area(dashboard|brand|admin)/feedback");
  assert.equal(rule.destination, "/:area/support");
  for (const area of ["dashboard", "brand", "admin"]) assert.ok(existsSync(`app/${area}/support/page.tsx`), area);
});
