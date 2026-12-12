import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cleanVisibilityMinFollowers, dropHidden, isHiddenFrom } from "../lib/campaign-visibility.ts";

describe("isHiddenFrom", () => {
  it("shows every campaign when the rule is off", () => {
    assert.equal(isHiddenFrom(null, 0, false), false);
    assert.equal(isHiddenFrom(undefined, 0, false), false);
  });

  it("hides the campaign below the bar and shows it at or above", () => {
    const c = 10_000;
    assert.equal(isHiddenFrom(c, 9_999, false), true);
    assert.equal(isHiddenFrom(c, 10_000, false), false);
    assert.equal(isHiddenFrom(c, 50_000, false), false);
  });

  it("keeps showing a campaign the clipper already joined", () => {
    assert.equal(isHiddenFrom(10_000, 0, true), false);
  });
});

describe("cleanVisibilityMinFollowers", () => {
  it("turns the rule off for null", () => {
    assert.equal(cleanVisibilityMinFollowers(null), null);
  });

  it("keeps a positive whole number", () => {
    assert.equal(cleanVisibilityMinFollowers(5000), 5000);
  });

  it("rejects zero, negatives, fractions and non-numbers", () => {
    for (const bad of [0, -1, 1.5, Number.NaN, "100", undefined]) {
      assert.throws(() => cleanVisibilityMinFollowers(bad), /follower/i, String(bad));
    }
  });
});

describe("dropHidden", () => {
  // Minimal stand-in for the Supabase query builder: every chain resolves to the table's rows.
  const fakeDb = (tables: Record<string, unknown[] | Error>) => ({
    from: (t: string) => {
      const res = tables[t] instanceof Error ? { data: null, error: tables[t] } : { data: tables[t], error: null };
      const q: any = { select: () => q, eq: () => q, then: (ok: any) => ok(res) };
      return q;
    },
  });
  const camps = [
    { id: "open", visibilityMinFollowers: null },
    { id: "gated", visibilityMinFollowers: 10_000 },
    { id: "joined", visibilityMinFollowers: 10_000 },
  ];

  it("keeps open and joined campaigns, drops gated ones below the bar", async () => {
    const db = fakeDb({ campaign_members: [{ campaign_id: "joined" }], social_accounts: [{ follower_count: 500 }] });
    assert.deepEqual((await dropHidden(db, "u", camps)).map((c) => c.id), ["open", "joined"]);
  });

  it("hides gated campaigns when the follower read fails", async () => {
    const db = fakeDb({ campaign_members: [], social_accounts: new Error("down") });
    assert.deepEqual((await dropHidden(db, "u", camps)).map((c) => c.id), ["open"]);
  });
});
