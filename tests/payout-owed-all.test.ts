/**
 * The admin "Estimated earned" column prices every clipper in one pass
 * (loadOwedByClipper). It must give each clipper exactly what their own
 * dashboard shows (loadOwed), or the two screens disagree about money.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { loadOwed, loadOwedByClipper } from "../lib/payout-owed.ts";

type Row = Record<string, any>;

/** In-memory tables answering the query chains payout-owed.ts uses. */
function fakeDb(tables: Record<string, Row[]>, bounds: Record<string, { latest: number; earliest: number }>) {
  const query = (rows: Row[]) => {
    let out = [...rows];
    const q: any = {
      select: () => q,
      eq: (col: string, v: unknown) => ((out = out.filter((r) => r[col] === v)), q),
      gt: (col: string, v: string) => ((out = out.filter((r) => r[col] > v)), q),
      in: (col: string, vs: unknown[]) => ((out = out.filter((r) => vs.includes(r[col]))), q),
      order: (col: string) => ((out = out.sort((a, b) => String(a[col]).localeCompare(String(b[col])))), q),
      limit: (n: number) => ((out = out.slice(0, n)), q),
      range: async (from: number, to: number) => ({ data: out.slice(from, to + 1), error: null }),
      then: (resolve: any) => resolve({ data: out, error: null }),
    };
    return q;
  };
  return {
    from: (t: string) => query(tables[t] ?? []),
    rpc: async (_fn: string, args: any) => ({
      data: (args.p_clips as string[]).filter((id) => bounds[id]).map((id) => ({ clip_id: id, ...bounds[id] })),
      error: null,
    }),
  };
}

const clip = (id: string, user_id: string, campaign_id: string, extra: Row = {}): Row => ({
  id, user_id, campaign_id, bounty_id: null, platform: "tiktok", account_handle: "", posted_at: null,
  submitted_at: "2026-12-01T00:00:00Z", freshness_enforced: false, paid_views: null, tracking_status: "tracking", ...extra,
});

const db = fakeDb(
  {
    clips: [
      clip("k1", "ana", "live"),
      clip("k2", "ana", "live", { bounty_id: "b1" }),
      clip("k3", "ben", "live", { paid_views: 50_000 }), // part already paid
      clip("k4", "ben", "ended"),
      clip("k5", "cat", "live", { tracking_status: "flagged" }), // flagged: never priced
    ],
    campaigns: [
      { id: "live", status: "active", ended_at: null, rate_per_100k: 30, min_views_per_post: 1000, min_views_total: 0 },
      { id: "ended", status: "paused", ended_at: "2026-12-10T00:00:00Z", rate_per_100k: 50, min_views_per_post: 0, min_views_total: 0 },
    ],
    bounties: [{ id: "b1", campaign_id: "live", rate_per_100k: 80 }],
    campaign_rate_tiers: [{ id: "t1", campaign_id: "live", min_followers: 10_000, multiplier: 1.5 }],
    social_accounts: [{ id: "s1", user_id: "ana", platform: "tiktok", handle: "ana", follower_count: 20_000, verified: true }],
  },
  {
    k1: { latest: 200_000, earliest: 0 },
    k2: { latest: 100_000, earliest: 0 },
    k3: { latest: 150_000, earliest: 0 },
    k4: { latest: 40_000, earliest: 0 },
    k5: { latest: 999_999, earliest: 0 },
  }
);

describe("loadOwedByClipper", () => {
  it("gives every clipper the same amount as their own dashboard", async () => {
    const all = await loadOwedByClipper(db);
    for (const user of ["ana", "ben"]) {
      assert.deepEqual(all.get(user), await loadOwed(db, user), user);
    }
    assert.ok((all.get("ana")?.total ?? 0) > 0 && (all.get("ben")?.total ?? 0) > 0);
  });

  it("leaves out clippers with no tracking clips", async () => {
    const all = await loadOwedByClipper(db);
    assert.equal(all.has("cat"), false);
  });
});

describe("a campaign's max paid views per post", () => {
  const capDb = (cap: number | null, kept: number | null) =>
    fakeDb(
      {
        clips: [clip("v", "ana", "capped", { cap_kept_views: kept })],
        campaigns: [{ id: "capped", status: "active", ended_at: null, rate_per_100k: 40, min_views_per_post: 0, min_views_total: 0, max_paid_views_per_clip: cap }],
        bounties: [],
        campaign_rate_tiers: [],
        social_accounts: [],
      },
      { v: { latest: 3_000_000, earliest: 0 } }
    );

  it("stops pay at the cap, and tags the clip", async () => {
    const owed = await loadOwed(capDb(2_000_000, null), "ana");
    assert.equal(owed.total, 800);
    assert.deepEqual(owed.capped, { v: 2_000_000 });
  });

  it("keeps the views a lowered cap protected", async () => {
    assert.equal((await loadOwed(capDb(1_000_000, 2_000_000), "ana")).total, 800);
  });

  it("pays everything when the campaign has no cap", async () => {
    const owed = await loadOwed(capDb(null, null), "ana");
    assert.equal(owed.total, 1200);
    assert.deepEqual(owed.capped, {});
  });
});
