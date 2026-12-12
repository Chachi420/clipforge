#!/usr/bin/env node
/**
 * Live SEO/AEO checker. Every line it prints is evidence from a real HTTP
 * response, so audit claims can be re-run instead of trusted.
 *
 *   node scripts/check-live-seo.mjs                  # https://wondeed.com
 *   node scripts/check-live-seo.mjs http://localhost:3000
 *
 * Exits 1 when any check fails. Read-only: GET requests only.
 */

const BASE = (process.argv[2] || "https://wondeed.com").replace(/\/+$/, "");
const results = [];
const record = (ok, name, detail = "") => results.push({ ok, name, detail });

async function get(path, { ua, redirect = "follow" } = {}) {
  const url = path.startsWith("http") ? path : BASE + path;
  const res = await fetch(url, {
    redirect,
    headers: ua ? { "user-agent": ua } : {},
    signal: AbortSignal.timeout(20_000),
  });
  return { res, body: await res.text() };
}

const first = (re, html) => html.match(re)?.[1] ?? null;
const hasNoindex = (html) => /<meta[^>]+name="robots"[^>]+content="[^"]*noindex/i.test(html);
const strip = (u) => u.replace(/\/+$/, "");

async function checkRobots() {
  const { res, body } = await get("/robots.txt");
  record(res.status === 200, "robots.txt is served", `HTTP ${res.status}`);
  record(/^sitemap:/im.test(body), "robots.txt names the sitemap");
}

async function checkSitemapPages() {
  const { res, body } = await get("/sitemap.xml");
  record(res.status === 200, "sitemap.xml is served", `HTTP ${res.status}`);
  const locs = [...body.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  const lastmods = new Set([...body.matchAll(/<lastmod>(.*?)<\/lastmod>/g)].map((m) => m[1]));
  record(
    lastmods.size !== 1,
    "sitemap lastmod values are real or absent (not one build timestamp)",
    `${lastmods.size} distinct value(s) across ${locs.length} URLs`
  );
  record(locs.some((l) => strip(new URL(l).pathname) === "/campaigns"), "sitemap lists /campaigns");

  for (const loc of locs) {
    // Fetch the path against BASE so a localhost run checks local pages.
    const path = new URL(loc).pathname;
    const { res: page, body: html } = await get(path);
    const canonical = first(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i, html);
    const problems = [];
    if (page.status !== 200) problems.push(`HTTP ${page.status}`);
    if (!first(/<title>(.*?)<\/title>/is, html)) problems.push("no <title>");
    if (!first(/<meta[^>]+name="description"[^>]+content="([^"]*)"/i, html)) problems.push("no meta description");
    if (!canonical) problems.push("no canonical");
    else if (strip(new URL(canonical).pathname) !== strip(path)) problems.push(`canonical -> ${canonical}`);
    if (hasNoindex(html)) problems.push("noindex on a sitemap URL");
    if (!/<meta[^>]+property="og:image"/i.test(html)) problems.push("no og:image");
    const h1s = (html.match(/<h1[\s>]/gi) ?? []).length;
    if (h1s !== 1) problems.push(`${h1s} <h1> tags`);
    record(problems.length === 0, `sitemap page ${path}`, problems.join("; "));
  }
}

async function checkLlmsTxt() {
  const { res, body } = await get("/llms.txt");
  record(res.status === 200, "llms.txt is served", `HTTP ${res.status}`);
  record(!/www\.wondeed\.com/i.test(body), "llms.txt uses the canonical host (no www)");
}

async function checkMissingPagesAreNotIndexable() {
  // With the root loading.tsx streaming, notFound() can't change the status
  // after bytes are sent; Next adds a noindex meta instead. Either is fine.
  for (const path of ["/blog/__checker-missing__", "/docs/__checker-missing__", "/u/__checker-missing__", "/__checker-missing__"]) {
    const { res, body } = await get(path);
    const ok = res.status === 404 || hasNoindex(body);
    record(ok, `missing page ${path} is 404 or noindex`, `HTTP ${res.status}${hasNoindex(body) ? " + noindex" : ""}`);
  }
}

async function checkPrivatePagesNoindex() {
  for (const path of ["/login", "/brand/login"]) {
    const { res, body } = await get(path);
    record(hasNoindex(body), `${path} is noindex`, `HTTP ${res.status}`);
  }
}

async function checkOldUrlsRedirect() {
  // Third-party reviews link these; a 404 throws their links away.
  for (const path of ["/terms", "/privacy", "/clippers", "/blog/get-paid-for-clipping-upi-paypal-crypto"]) {
    const { res } = await get(path, { redirect: "manual" });
    const ok = res.status >= 300 && res.status < 400;
    record(ok, `old URL ${path} redirects`, `HTTP ${res.status} ${res.headers.get("location") ?? ""}`.trim());
  }
}

async function checkBotAccess() {
  const bots = {
    Googlebot: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    Bingbot: "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
    "OAI-SearchBot": "OAI-SearchBot/1.0 (+https://openai.com/searchbot)",
    "Claude-SearchBot": "Claude-SearchBot/1.0 (+https://support.anthropic.com)",
    PerplexityBot: "PerplexityBot/1.0 (+https://perplexity.ai/perplexitybot)",
  };
  for (const [name, ua] of Object.entries(bots)) {
    const { res, body } = await get("/", { ua });
    record(res.status === 200 && /<h1/i.test(body), `${name} gets the server-rendered home page`, `HTTP ${res.status}`);
  }
}

const checks = [checkRobots, checkSitemapPages, checkLlmsTxt, checkMissingPagesAreNotIndexable, checkPrivatePagesNoindex, checkOldUrlsRedirect, checkBotAccess];
for (const check of checks) {
  try {
    await check();
  } catch (err) {
    record(false, check.name, `request failed: ${err.message}`);
  }
}

for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? `  (${r.detail})` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed  [${BASE}]`);
process.exit(failed ? 1 : 0);
