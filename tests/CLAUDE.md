# tests — `node:test` suite (no jest/vitest), run by CI with `npx tsc --noEmit`

Root CLAUDE.md has the commands (`npm test`, single file, `--test-name-pattern`). Node runs `.ts` natively (type stripping; the local runtime is Node 26, `registerHooks` needs ≥ 22.15). Two `it.skip` in `budget-display.test.ts` are leftovers from when the budget ratio was admin-only.

## Four test styles in this folder (pick the lightest that proves the rule)
1. **Pure import** (most files): import the module with a relative path and explicit `.ts` (`import { roundCents } from "../lib/payout-math.ts"`), call it, `assert` from `node:assert/strict`. Works only if that module and everything it imports also use relative `.ts` imports with no `@/` alias and no Next-only APIs.
2. **Injected fake DB**: modules that take a `db` argument (`lib/brand-spend.ts`, `lib/budget-progress.ts`, `lib/admin-ledger.ts`, `lib/payout-owed.ts`, `lib/clip-approval.ts`, …) get a hand-written object with `from()` / `rpc()` that returns `{ data, error }`. See `brand-spend.test.ts`, `admin-ledger.test.ts`, `payout-owed-all.test.ts`.
3. **Real action file behind a module hook**: `delete-clip.test.ts`, `payment-method-actions.test.ts`, `account-verify.test.ts`, `upload-without-verification.test.ts`, `clip-approval.test.ts`, `eligibility-average-views.test.ts`, `payout-destination.test.ts`, and the Discord tests via `helpers/discord-stubs.ts`. They call `registerHooks` from `node:module` with:
   - a `STUBBED` map: specifier → exported names (`"next/cache": ["revalidatePath"]`, `"./supabase/server": ["createClient"]`, `"./supabase/service": ["createServiceClient"]`, `"@vercel/functions": ["waitUntil"]`, …). Stubs forward to `globalThis.__fake` (or `globalThis.__stubs` in `helpers/discord-stubs.ts`), which the test fills in.
   - a resolver that, **only for importers under `/lib/`**, appends `.ts` to extensionless relative imports. It does not map `@/`, so a `lib/` file with an `@/…` import can't be loaded this way.
   - The stub key must match the import specifier text exactly as written in the importing file (`"./supabase/server"` from `lib/actions.ts`, `"../supabase/service"` from `lib/discord/*`).
4. **Source-text checks**: read a file with `readFileSync` and assert on its text when behavior can't be run cheaply: `campaign-ended-on-budget.test.ts` (budget gate order inside `uploadClips`), `action-result.test.ts`, `site-facts.test.ts`, parts of `budget-progress.test.ts`. They break on refactors that rename things; update the assertion together with the code.

Other special harnesses: `middleware-auth.test.ts` runs the real `middleware.ts` against a local fake Supabase Auth signing ES256 tokens (maps `next/server` → `next/server.js`); `discord-setup.test.ts` runs `scripts/discord-setup.mjs` with `--import helpers/fake-discord.mjs` (fake `fetch` for the Discord API, `FAKE_SERVER` env seeds existing channels/commands); `discord-listener.test.ts` imports `bot-listener/nudge.mjs` directly.

## helpers/
- `discord-stubs.ts`: import it **before** anything from `lib/discord`. Stubs `../actor`, `./link`, `./rest`, `../supabase/service`, `../db`, `../actions`, `../reel-actions`, `../admin-actions`, `../payout-actions`, `../payout-owed`, `@vercel/functions`. A new import in `lib/discord/interactions.ts` that touches Supabase/Next must be added here.
- `fake-discord.mjs`: preload for the setup script; prints `REQ METHOD path` per request and throws on unknown routes.

## Testing a server action's logic
`"use server"` files import Next and Supabase, so don't import them in a pure test. Pull the decision into a plain module and test that; the action keeps only I/O. Existing examples: `lib/payout-request.ts` (`computeRequest`) behind `requestPayout`, `lib/view-cap.ts` behind the brand form + payout math, `lib/budget-progress.ts`, `lib/campaign-overview-math.ts` behind `getCampaignOverview`, `lib/clips-overview.ts` behind the Clips page, `lib/funnel.ts` behind `/admin/funnel`, `lib/table-sort.ts` behind `components/admin/SortableTable.tsx`, `lib/discord/linked-check.ts` behind `/api/discord/linked`. When the behavior *is* the I/O sequence (e.g. "never delete a clip in a payout"), use style 3.

## The action-result guard (`action-result.test.ts`)
- Tests `attempt`/`call`/`unwrap` (Next `redirect`/`notFound` digests are re-thrown; `undefined` from a redirected action counts as success).
- Collects every name matching `export async function NAME(…) { return attempt(` or `… return tracked("x", () => attempt(` in `ACTION_MODULES` (`lib/admin-actions.ts`, `lib/brand-actions.ts`, `lib/eligibility.ts`, `lib/actions.ts`, `lib/api-key-actions.ts`, `lib/feedback-actions.ts`), then fails on any call `NAME(` in `app/`, `components/`, `lib/` not immediately preceded by `call(`.
- If you add a new action module with wrapped actions, add it to `ACTION_MODULES` (currently missing: `lib/payout-actions.ts`, `lib/admin-refresh-views.ts`; their callers do use `call()` today).

## site-facts.test.ts
Each `Fact` has `evidence()` (asserts the product rule from code, e.g. `lib/actions.ts` throws for X, `components/JsonLd.tsx` `SITE_URL`) and `contradicts(line, next)` (regex over every copy line of public pages: `app/page.tsx`, `PUBLIC_DIRS` under `app/`, root `components/*.tsx`, `lib/docs-articles.tsx`, `lib/blog-posts.tsx`, `lib/blog/*`, `public/llms.txt`, `public/pricing.md`; comment lines skipped, `next` is the following line because JSX wraps sentences). Current facts include: X can't earn yet, canonical `https://wondeed.com`, no platform follower minimum, clips without a verified account, payouts on request, Approved vs Verified wording, YouTube-only official API, manual fraud checks, payout methods, budget as percent only, no platform fee, rates not public, unused budget stays in balance, cap overshoot (#24).
- Evidence fails → the product changed: update the fact and the copy together. Copy fails → fix the page text, not the regex, unless the claim is now true.
- A new public directory under `app/` must be added to `PUBLIC_DIRS` or its copy is never checked. Pair with `npm run check:seo [url]` for the running site.

## Conventions
- `describe`/`it` from `node:test`, `assert` from `node:assert/strict`, test names are plain-English behavior statements.
- No network: fake `fetch`, fake DB, or local `http` servers only.
- Tests are type-checked by `tsc` too (tsconfig includes `**/*.ts`), which is why hook typings are cast locally instead of relying on `@types/node` 20.
