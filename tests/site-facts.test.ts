/**
 * Public copy must agree with what the code actually does. Answer engines
 * quote our pages (and third-party reviews quote our contradictions), so a
 * claim the product doesn't back is a bug, not a wording issue.
 *
 * Each fact has two halves:
 *   evidence: proves the fact from the code. If this fails, the product
 *             changed: update the fact and the copy rule together.
 *   copy:     scans every public page for lines that contradict the fact.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const read = (path: string) => readFileSync(path, "utf8");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : path.endsWith(".tsx") ? [path] : [];
  });
}

// Pages anyone (or any crawler) can read without logging in.
const PUBLIC_DIRS = ["faq", "clip", "brands", "pricing", "trust", "policies", "campaigns", "onboard", "contact", "docs", "blog", "tools", "clipping-jobs-india"];
const PUBLIC_FILES = [
  "public/llms.txt",
  "public/pricing.md",
  "app/page.tsx",
  "lib/docs-articles.tsx",
  "lib/blog-posts.tsx",
  ...walk("lib/blog"),
  ...PUBLIC_DIRS.flatMap((d) => walk(join("app", d))),
  ...readdirSync("components").filter((f) => f.endsWith(".tsx")).map((f) => join("components", f)),
];

/** Copy lines, skipping code comments (they describe code, not the product).
 *  `next` is the following copy line: JSX wraps sentences across lines. */
function copyLines(): { where: string; text: string; next: string }[] {
  return PUBLIC_FILES.flatMap((file) => {
    const lines = read(file)
      .split("\n")
      .map((text, i) => ({ where: `${file}:${i + 1}`, text: text.trim() }))
      .filter(({ text }) => !/^(\*|\/\/|\/\*)/.test(text));
    return lines.map((l, i) => ({ ...l, next: lines[i + 1]?.text ?? "" }));
  });
}

type Fact = {
  name: string;
  evidence: () => void;
  /** Returns a reason when the line contradicts the fact, else null. */
  contradicts: (line: string, next: string) => string | null;
};

// "1,000+ followers", "at least 500 followers", "follower count drops below 1,000".
const MIN_FOLLOWERS =
  /\d[\d,]*\s*k?\+\s*followers?|(at least|minimum( of)?|below|under)\s+\d[\d,]*\s*k?\s*followers?|followers?[^.]{0,30}\b(below|under|at least)\s+\d/i;

const NETWORKS = /YouTube|TikTok|Instagram|Reels|Shorts/;
// JSX copy writes the apostrophe as &apos;.
const X_CAVEAT = /isn(['’]|&apos;)t (live|available)|not (live|available)|can(['’]|&apos;)t earn|coming soon/i;

const FACTS: Fact[] = [
  {
    name: "X clips can't earn yet",
    evidence: () => {
      const src = read("lib/actions.ts");
      assert.match(src, /if \(platform === "x"\) \{\s*throw new Error\("X tracking isn't live yet/);
    },
    contradicts: (line) =>
      /\bX\b/.test(line) && NETWORKS.test(line) && !X_CAVEAT.test(line)
        ? "lists X as a place to post/earn without saying X tracking isn't live"
        : null,
  },
  {
    name: "the canonical host is https://wondeed.com (no www)",
    evidence: () => {
      assert.match(read("components/JsonLd.tsx"), /SITE_URL = "https:\/\/wondeed\.com"/);
    },
    contradicts: (line) => (/www\.wondeed\.com/i.test(line) ? "uses www.wondeed.com" : null),
  },
  {
    name: "Wondeed has no follower minimum (only a campaign can set one)",
    evidence: () => {
      const verify = read("lib/verification.ts");
      // Verification records the count but never compares it.
      assert.match(verify, /follower_count: profile\.followers \?\? 0/);
      assert.doesNotMatch(verify, /followers?\s*(<|>|<=|>=)\s*\d/i);
      // New campaigns are open to everyone unless the brand picks otherwise.
      assert.match(
        read("supabase/migrations/015_campaign_eligibility.sql"),
        /eligibility_type text not null default 'open'/
      );
    },
    contradicts: (line, next) => {
      const text = `${line} ${next}`;
      const hit = MIN_FOLLOWERS.exec(text);
      if (!hit || hit.index >= line.length) return null; // must start on this line
      if (/campaign|\?/i.test(text)) return null; // a campaign's own rule, or a question
      return "states a follower minimum, but Wondeed has none (only a campaign can set one)";
    },
  },
  {
    name: "clips can be submitted without a verified account",
    evidence: () => {
      const src = read("lib/actions.ts");
      // Behaviour is covered by tests/upload-without-verification.test.ts; this
      // catches the old "no verified account, no upload" gate coming back.
      assert.doesNotMatch(src, /(verified|mine)\.length === 0/);
    },
    contradicts: (line, next) => {
      const text = `${line} ${next}`;
      const hit =
        /unverified\s+accounts?\s+(are|is|get)\s+rejected|only\s+(post|accepted)?\s*from\s+(your\s+)?verified|verified accounts only|(must|has to|have to)\s+(come|be)\s+from\s+(a|an|one of your)\s+(verified|Active)|no verified account, no earnings/i.exec(
          text
        );
      return hit && hit.index < line.length ? "says clips need a verified account, but verifying is optional" : null;
    },
  },
  {
    name: "payouts are on request (no monthly cycle)",
    evidence: () => {
      assert.match(read("lib/payout-actions.ts"), /export async function requestPayout\(/);
      assert.match(read("lib/payout-math.ts"), /MIN_PAYOUT_USD = 10;/);
    },
    contradicts: (line) =>
      /monthly payout|payout cycle|(paid out|processed) in cycles|verified cycles|through the month/i.test(line)
        ? "describes payout cycles, but clippers request payouts whenever they have $10"
        : null,
  },
  {
    name: "an approved clip reads Approved (Verified is for accounts)",
    evidence: () => {
      assert.match(read("lib/clip-status.ts"), /tracking: \{ label: "Approved"/);
      const docs = read("lib/docs-articles.tsx");
      assert.match(docs, /then <strong className=\{strong\}>Approved<\/strong>/);
    },
    contradicts: (line) =>
      /Verified<\/strong>( once approved| — the clip)/.test(line) ? "calls an approved clip Verified" : null,
  },
  {
    name: "only YouTube views come from an official API (Instagram/TikTok are read from public posts)",
    evidence: () => {
      assert.match(read("lib/view-scan.ts"), /YouTube is the only platform with a free, keyed stats API/);
    },
    contradicts: (line) =>
      /platform APIs|official sources/i.test(line) ? "implies every platform's views come from an official API" : null,
  },
  {
    name: "fraud checks are manual (no automatic spike or bot detection)",
    evidence: () => {
      assert.doesNotMatch(read("lib/view-scan.ts"), /spike|viewbot|anomal/i);
    },
    contradicts: (line) =>
      /spike detection|viewbot detection|view spikes|sudden spikes|strip out bot|fraud detection/i.test(line)
        ? "promises automatic detection that isn't built"
        : null,
  },
  {
    name: "payouts go by UPI, PayPal, or USDT/USDC on Ethereum only",
    evidence: () => {
      assert.match(
        read("lib/types.ts"),
        /export type PayoutMethod = "paypal" \| "usdt_eth" \| "usdc_eth" \| "upi";/
      );
    },
    contradicts: (line) =>
      /bitcoin|\bBTC\b|bank transfer|wire transfer|venmo|cash app|\bTRC-?20\b|\bSOL\b/i.test(line) &&
      !/does not pay|doesn['’]t pay|not supported/i.test(line)
        ? "offers a payout method the code doesn't support"
        : null,
  },
  {
    name: "public pages show a campaign's budget use as a percent only, never dollars",
    evidence: () => {
      // The brand's bar reaches public pages through withoutMoney, which keeps
      // the percent and drops the dollars (tests/budget-progress.test.ts).
      assert.match(read("lib/public-campaigns.ts"), /budgetProgress = c\.budgetProgress && \{ pct: c\.budgetProgress\.pct \}/);
      assert.match(read("components/BudgetProgress.tsx"), /"Budget used"/);
    },
    contradicts: (line, next) =>
      /budget (bar|progress)|how much of the budget/i.test(`${line} ${next}`) && /\$\d/.test(`${line} ${next}`) && !/example/i.test(`${line} ${next}`)
        ? "quotes budget progress in dollars, but public pages show only a percent"
        : null,
  },
  {
    name: "there is no platform fee: clippers earn the full rate",
    evidence: () => {
      // No fee anywhere in the money code: payouts use the rate as-is, and
      // brand spend is exactly what clippers earned.
      for (const f of ["lib/payout-math.ts", "lib/payout-request.ts", "lib/brand-spend.ts", "lib/payout-owed.ts"]) {
        assert.doesNotMatch(read(f), /take_?rate|PLATFORM_TAKE/i);
      }
      assert.match(read("lib/campaign-limits.ts"), /from "\.\/brand-spend"/);
    },
    contradicts: (line) =>
      /\d+ ?% (platform )?(fee|cut|take)|(platform|standard) (fee|take|cut) (is|of)|before (the |Wondeed['’]s )?(platform )?fee|minus the (platform )?fee|fee (is )?(included|agreed)/i.test(line)
        ? "mentions a platform fee, but Wondeed takes none"
        : null,
  },
  {
    name: "what live campaigns pay is not public (signed-in clippers only)",
    evidence: () => {
      assert.match(read("app/campaigns/page.tsx"), /\.map\(withoutMoney\)/);
    },
    contradicts: (line, next) =>
      /campaigns? (on Wondeed )?(have set|currently pay|pays?|paying) (rates? of )?\$\d/i.test(`${line} ${next}`) &&
      !/example/i.test(`${line} ${next}`)
        ? "quotes what a Wondeed campaign pays, but rates are only for signed-in clippers"
        : null,
  },
  {
    name: "unused budget stays in the brand's balance (no automatic refund)",
    evidence: () => {
      for (const f of ["lib/brand-actions.ts", "lib/admin-actions.ts", "lib/campaign-limits.ts"]) {
        const code = read(f).split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
        assert.doesNotMatch(code, /refund/i);
      }
    },
    contradicts: (line) =>
      /(is|are|gets?) (automatically )?refunded|refund(ed)? (when|at) the campaign ends/i.test(line)
        ? "promises a refund the code doesn't do"
        : null,
  },
  {
    name: "a campaign pauses at the first check after its cap, so it can briefly overshoot (#24)",
    evidence: () => {
      // Limits run on a schedule, not on every view. When #24 makes the cap
      // exact, update this fact and the copy rule together.
      assert.match(read("lib/campaign-limits.ts"), /can overshoot by at most the views gained between two scans/);
    },
    contradicts: (line) =>
      /never (exceed|spend more|go over)|can['’]t (exceed|go over)|cannot exceed|hard budget cap/i.test(line)
        ? "promises spend can never pass the cap, but limits are only checked daily and after payout requests"
        : null,
  },
];

describe("public copy agrees with the code", () => {
  for (const fact of FACTS) {
    describe(fact.name, () => {
      it("is still true in the code", fact.evidence);
      it("no public page contradicts it", () => {
        const hits = copyLines()
          .map(({ where, text, next }) => ({ where, text, why: fact.contradicts(text, next) }))
          .filter((h) => h.why);
        assert.deepEqual(
          hits.map((h) => `${h.where}  ${h.why}\n    ${h.text.slice(0, 140)}`),
          [],
          `${hits.length} line(s) contradict "${fact.name}"`
        );
      });
    });
  }
});
