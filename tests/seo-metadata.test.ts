/**
 * Search-engine metadata rules that are easy to break silently.
 * Text checks on the source, like site-facts.test.ts.
 */
import { it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

const read = (path: string) => readFileSync(path, "utf8");

function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return pages(path);
    return name === "page.tsx" ? [path] : [];
  });
}

// Indexable pages; login, dashboards and admin are noindex and need no canonical.
const PUBLIC_DIRS = ["faq", "clip", "brands", "pricing", "trust", "policies", "campaigns", "contact", "docs", "blog", "tools", "clipping-jobs-india"];

/** True when the page or a layout between it and app/ declares a canonical. */
function hasCanonical(page: string): boolean {
  for (let dir = dirname(page); dir !== "app" && dir !== "."; dir = dirname(dir)) {
    const layout = join(dir, "layout.tsx");
    if (existsSync(layout) && read(layout).includes("canonical")) return true;
  }
  return read(page).includes("canonical");
}

it("every public page sets its own canonical (the root layout has none, #115)", () => {
  assert.ok(!/canonical/.test(read("app/layout.tsx").replace(/\/\/.*$/gm, "")), "root layout must not set a default canonical");
  const missing = ["app/page.tsx", ...PUBLIC_DIRS.flatMap((d) => pages(join("app", d)))].filter((p) => !hasCanonical(p));
  assert.deepEqual(missing, []);
});

it("public clipper profiles are noindex (#116)", () => {
  assert.match(read("app/u/[id]/page.tsx"), /index:\s*false/);
});

it("/clip redirects to / and nothing links to /clip (#114)", () => {
  assert.match(read("next.config.js"), /source:\s*"\/clip",\s*destination:\s*"\/"/);
  const linking = ["components/MarketingNav.tsx", "components/MarketingFooter.tsx", "components/MobileMenu.tsx", "app/campaigns/signup-brief.tsx"]
    .filter((f) => /href[:=]\s*"\/clip"/.test(read(f)));
  assert.deepEqual(linking, []);
});

it("blog titles and descriptions fit in search results (#117)", () => {
  const src = read("lib/blog-posts.tsx");
  const posts = src.split(/\n  \{\n    slug: /).slice(1);
  assert.ok(posts.length >= 8, "expected to find the blog posts");
  const str = (block: string, key: string) => {
    const m = block.match(new RegExp(`\\n    ${key}:\\s*("(?:[^"\\\\]|\\\\.)*")`));
    return m ? (JSON.parse(m[1]) as string) : undefined;
  };
  const tooLong = posts.flatMap((block) => {
    const title = str(block, "seoTitle") ?? str(block, "title") ?? "";
    const excerpt = str(block, "excerpt") ?? "";
    return [
      ...(title.length > 60 ? [`title ${title.length}: ${title}`] : []),
      ...(excerpt.length > 160 ? [`excerpt ${excerpt.length}: ${excerpt.slice(0, 40)}…`] : []),
    ];
  });
  assert.deepEqual(tooLong, []);
});

it("AI-facing fact files carry an as-of date and say where Wondeed operates (#122)", () => {
  for (const file of ["public/llms.txt", "public/pricing.md"]) {
    const text = read(file);
    assert.match(text, /Facts as of \d{1,2} [A-Z][a-z]+ \d{4}\./, `${file}: missing "Facts as of" date`);
    assert.match(text, /worldwide/, `${file}: missing geography`);
  }
});
