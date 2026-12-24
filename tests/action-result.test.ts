/**
 * Guards the server-action error transport (lib/action-result.ts).
 *
 * In production Next.js hides the message of any error thrown from a server
 * action ("An error occurred in the Server Components render…"). Client-facing
 * actions return failures as data instead; callers unwrap with call(). These
 * tests pin that contract and fail if a caller skips call(), which would make
 * a failed approval look like a success.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { attempt, call, unwrap } from "../lib/action-result.ts";

describe("attempt / call", () => {
  it("passes data through on success", async () => {
    assert.deepEqual(await attempt(async () => ({ slug: "x" })), { ok: true, data: { slug: "x" } });
    assert.equal(await call(attempt(async () => 42)), 42);
  });

  it("keeps the real message on failure", async () => {
    const r = await attempt(async () => {
      throw new Error("Cannot approve yet: this brand's balance is $0.00.");
    });
    assert.deepEqual(r, { ok: false, error: "Cannot approve yet: this brand's balance is $0.00." });
    await assert.rejects(call(Promise.resolve(r)), /balance is \$0\.00/);
  });

  it("rethrows Next.js redirect/notFound control flow", async () => {
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/login;307;" });
    await assert.rejects(attempt(async () => { throw redirect; }), (e) => e === redirect);
  });

  it("treats a redirected (empty) response as success, garbage as failure", () => {
    assert.equal(unwrap(undefined as any), undefined);
    assert.throws(() => unwrap({ nope: 1 } as any), /Unexpected server response/);
  });
});

// Every action wrapped with attempt() in these modules must be awaited via call().
const ROOT = path.resolve(import.meta.dirname, "..");
const ACTION_MODULES = ["lib/admin-actions.ts", "lib/brand-actions.ts", "lib/eligibility.ts", "lib/actions.ts", "lib/api-key-actions.ts", "lib/feedback-actions.ts", "lib/reel-actions.ts"];

function wrappedNames(): Set<string> {
  const names = new Set<string>();
  for (const m of ACTION_MODULES) {
    const src = fs.readFileSync(path.join(ROOT, m), "utf8");
    for (const match of src.matchAll(/export async function (\w+)\([^)]*\)\s*\{\s*return (?:tracked\("\w+", \(\) => )?attempt\(/g)) names.add(match[1]);
  }
  return names;
}

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) sourceFiles(p, out);
    else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

describe("callers unwrap client-facing actions", () => {
  it("finds the wrapped actions", () => {
    const names = wrappedNames();
    for (const n of ["approveCampaign", "rejectCampaign", "reviewClip", "createCampaignBrief", "uploadClips"]) {
      assert.ok(names.has(n), `${n} should be wrapped`);
    }
  });

  it("never calls a wrapped action without call()", () => {
    const names = wrappedNames();
    const skip = new Set([...ACTION_MODULES, "lib/action-result.ts"].map((m) => path.join(ROOT, m)));
    const offenders: string[] = [];
    for (const f of [...sourceFiles(path.join(ROOT, "app")), ...sourceFiles(path.join(ROOT, "components")), ...sourceFiles(path.join(ROOT, "lib"))]) {
      if (skip.has(f)) continue;
      const src = fs.readFileSync(f, "utf8");
      for (const n of names) {
        const re = new RegExp(`(?<![\\w$])((?:[ab]\\.)?${n})\\(`, "g");
        for (const m of src.matchAll(re)) {
          const before = src.slice(Math.max(0, m.index! - 5), m.index!);
          if (before.endsWith("call(")) continue;
          const line = src.slice(0, m.index!).split("\n").length;
          offenders.push(`${path.relative(ROOT, f)}:${line} ${n}(`);
        }
      }
    }
    assert.deepEqual(offenders, [], "wrap these with call(...)");
  });
});
