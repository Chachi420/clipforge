import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CONNECT_PATH, afterConnect, connectPath, connectRedirect } from "../lib/discord/connect-gate.ts";

const clipper = { role: "clipper", linked: false, skipped: false, pathname: "/dashboard", search: "" };

test("a clipper without Discord is sent to the connect screen", () => {
  assert.equal(connectRedirect(clipper), `${CONNECT_PATH}?next=%2Fdashboard`);
});

test("the page they asked for survives the detour", () => {
  assert.equal(
    connectRedirect({ ...clipper, pathname: "/dashboard/campaigns/andha-pyar" }),
    `${CONNECT_PATH}?next=%2Fdashboard%2Fcampaigns%2Fandha-pyar`
  );
});

test("so does what they were about to do there", () => {
  assert.equal(
    connectRedirect({ ...clipper, pathname: "/dashboard/payments", search: "?add=1" }),
    `${CONNECT_PATH}?next=${encodeURIComponent("/dashboard/payments?add=1")}`
  );
});

test("nobody else is stopped", () => {
  assert.equal(connectRedirect({ ...clipper, linked: true }), null);
  assert.equal(connectRedirect({ ...clipper, skipped: true }), null);
  assert.equal(connectRedirect({ ...clipper, role: "brand" }), null);
  assert.equal(connectRedirect({ ...clipper, role: null }), null, "unreadable profile");
});

test("Settings and the connect screen itself are never gated", () => {
  assert.equal(connectRedirect({ ...clipper, pathname: "/dashboard/settings" }), null);
  assert.equal(connectRedirect({ ...clipper, pathname: CONNECT_PATH }), null);
});

test("no path, or one outside the dashboard, is left alone", () => {
  assert.equal(connectRedirect({ ...clipper, pathname: null }), null);
  assert.equal(connectRedirect({ ...clipper, pathname: "/admin" }), null);
});

test("afterConnect only returns to a dashboard page", () => {
  assert.equal(afterConnect("/dashboard/clips"), "/dashboard/clips");
  assert.equal(afterConnect(undefined), "/dashboard");
  assert.equal(afterConnect("https://evil.test"), "/dashboard");
  assert.equal(afterConnect("//evil.test"), "/dashboard");
  assert.equal(afterConnect("/dashboardevil"), "/dashboard");
  assert.equal(afterConnect(`${CONNECT_PATH}?start=1`), "/dashboard", "no loop back to itself");
  assert.equal(afterConnect("/dashboard/..//evil.test"), "/dashboard");
  assert.equal(afterConnect("/dashboard/%2e%2e//evil.test"), "/dashboard");
  assert.equal(afterConnect("/dashboard/../admin"), "/dashboard");
  assert.equal(afterConnect("/dashboard/payments?add=1"), "/dashboard/payments?add=1");
});

test("connectPath builds every link to the screen", () => {
  assert.equal(connectPath(), CONNECT_PATH);
  assert.equal(connectPath({ start: true }), `${CONNECT_PATH}?start=1`);
  assert.equal(connectPath({ next: "/dashboard/clips" }), `${CONNECT_PATH}?next=%2Fdashboard%2Fclips`);
});

// These two can't import the constant (one deploys alone, one is a plain script).
test("the listener and the setup script link to the same place", () => {
  for (const file of ["bot-listener/index.mjs", "scripts/discord-setup.mjs"]) {
    assert.ok(readFileSync(file, "utf8").includes(connectPath({ start: true })), file);
  }
});
