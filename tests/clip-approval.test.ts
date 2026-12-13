/** Checks shared by every way an admin approves a clip or pays a request. */
import * as nodeModule from "node:module";
import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";

(nodeModule as any).registerHooks({
  resolve(spec: string, ctx: any, next: any) {
    const local = ctx.parentURL?.includes("/lib/") && spec.startsWith(".") && !spec.endsWith(".ts");
    return next(local ? `${spec}.ts` : spec, ctx);
  },
});
const { approvalBlock, fillPageName, payoutBlock } = await import("../lib/clip-approval.ts");

type Row = Record<string, any>;
let tables: Record<string, Row[]>;
const db = {
  from(table: string) {
    const filters: ((r: Row) => boolean)[] = [];
    let patch: Row | null = null;
    const get = (r: Row, path: string) => path.split(".").reduce((v: any, k) => v?.[k], r);
    const run = () => {
      const hit = tables[table].filter((r) => filters.every((f) => f(r)));
      if (patch) hit.forEach((r) => Object.assign(r, patch));
      return hit;
    };
    const q: any = {
      select: () => q,
      limit: () => q,
      update: (p: Row) => ((patch = p), q),
      eq: (c: string, v: any) => (filters.push((r) => get(r, c) === v), q),
      neq: (c: string, v: any) => (filters.push((r) => get(r, c) !== v), q),
      ilike: (c: string, v: string) => (filters.push((r) => r[c].toLowerCase() === v.replace(/\\(.)/g, "$1").toLowerCase()), q),
      single: async () => ({ data: run()[0] ?? null, error: null }),
      then: (ok: any) => Promise.resolve({ data: run(), error: null }).then(ok),
    };
    return q;
  },
};

beforeEach(() => {
  tables = {
    clips: [{ id: "c1", platform: "instagram", user_id: "u1", account_handle: "", tracking_status: "pending_review" }],
    social_accounts: [{ platform: "instagram", handle: "@Owned", user_id: "u2", verified: true }],
    payout_items: [],
  };
});

describe("approving a clip", () => {
  const page = (account_handle: string, user_id = "u1") => ({ platform: "instagram", account_handle, user_id });
  it("needs the page name first", async () => assert.match((await approvalBlock(db, page("")))!, /Add the page name/));
  it("is refused once another clipper has verified the page", async () =>
    assert.match((await approvalBlock(db, page("@owned")))!, /already verified by another/));
  it("is fine for the page's owner, and for a page nobody verified", async () => {
    assert.equal(await approvalBlock(db, page("@owned", "u2")), null);
    assert.equal(await approvalBlock(db, page("@free")), null);
  });
});

describe("filling in a page name", () => {
  it("saves the cleaned name", async () => {
    assert.equal(await fillPageName(db, "c1", " Fan.Page "), "@fan.page");
    assert.equal(tables.clips[0].account_handle, "@fan.page");
  });
  it("never overwrites a name, and only works in review", async () => {
    tables.clips[0].account_handle = "@real";
    await assert.rejects(fillPageName(db, "c1", "other"), /no page name/);
    Object.assign(tables.clips[0], { account_handle: "", tracking_status: "tracking" });
    await assert.rejects(fillPageName(db, "c1", "other"), /Only a clip in review/);
  });
  it("refuses a page another clipper has verified", async () => {
    await assert.rejects(fillPageName(db, "c1", "@owned"), /already verified by another/);
    assert.equal(tables.clips[0].account_handle, "");
  });
});

describe("marking a payout paid", () => {
  it("is refused while the request includes a flagged clip", async () => {
    tables.payout_items = [
      { payout_id: "p1", clip_id: "c1", clips: { tracking_status: "flagged" } },
      { payout_id: "p1", clip_id: "c2", clips: { tracking_status: "tracking" } },
      { payout_id: "p2", clip_id: "c3", clips: { tracking_status: "tracking" } },
    ];
    assert.match((await payoutBlock(db, "p1"))!, /includes 1 flagged clip,/);
    assert.equal(await payoutBlock(db, "p2"), null);
  });
});
