# lib — all server logic, data access and pure domain math

Root CLAUDE.md covers client selection, `attempt()`/`call()`, `tracked()`, and the money model summary. This file maps modules by domain and lists the rules each one protects.

## Three kinds of module (know which you're in before editing)
1. **`"use server"` action files** — `actions.ts`, `admin-actions.ts`, `brand-actions.ts`, `payout-actions.ts`, `eligibility.ts`, `feedback-actions.ts`, `api-key-actions.ts`, `admin-refresh-views.ts`, `campaign-overview.ts`, `page-error-action.ts`, `reel-actions.ts` (plus `app/dashboard/{connect-discord,notifications}/actions.ts`).
   - **Every export is a public POST endpoint**, callable with any arguments by anyone who can load a page. Each must authenticate itself (`requireAdmin`, `requireBrand`, `getSessionUser`) and never trust an id argument without an ownership check. This is why `campaign-eligibility.ts` (takes a user id from its caller) is deliberately *not* a `"use server"` file.
   - Only async functions may be exported (`next build` fails otherwise). Constants/types/sync helpers go in a plain module (`admin-db.ts`, `action-result.ts`, `feedback.ts`, `content-options.ts`).
   - Client-facing mutations use the `x__impl` + `export async function x(...args: Parameters<typeof x__impl>) { return attempt(() => x__impl(...args)); }` shape (optionally `tracked("flow", () => attempt(...))`). The guard in `tests/action-result.test.ts` matches it by regex (see `tests/CLAUDE.md`) and only scans the files in its `ACTION_MODULES` list (currently not `payout-actions.ts`, `admin-refresh-views.ts`).
2. **Pure, tested modules** — no I/O or take a `db` argument; imported directly by `node --test`.
3. **Server-only helpers** — use Supabase/Next/React APIs, not loadable by plain Node tests (`db.ts`, `brand-db.ts`, `auth.ts`, `clipper-money.ts`, `dashboard-profile.ts`, `flow-log.ts`, `verification.ts`, `view-scan.ts`, …).

## Import rule for tested modules
- A module a test imports directly must use relative imports **with explicit `.ts`** (`import { roundCents } from "./payout-math.ts"`), no `@/` alias, no `next/*`. Examples that follow it: `payout-owed.ts`, `payout-request.ts`, `budget-progress.ts`, `budget-display.ts`, `admin-ledger.ts`, `earned-totals.ts`, `payout-views.ts`.
- Tests that run real action files (`tests/delete-clip.test.ts`, `tests/payment-method-actions.test.ts`, `tests/discord-flows.test.ts`) install a `node:module` `registerHooks` resolver that appends `.ts` to extensionless relative imports *from files under `/lib/`* and stubs `next/cache`, `./supabase/server`, etc. That hook does not map `@/`, so any `@/lib/...` import makes a module unloadable there (e.g. `admin-actions.ts` imports `@/lib/duplicate-post`; `campaign-limits.ts` imports `@/lib/admin-internal` and `@/lib/format`). Prefer relative imports in `lib/`.
- `middleware.ts` imports `./lib/discord/connect-gate.ts` with the extension for the same reason (`tests/middleware-auth.test.ts`, `tests/connect-gate.test.ts`).

## Domain map
**Auth / identity / actor**: `auth.ts` (`getSessionUser` = `cache()`d `getUser()`; `sessionUserIdFromCookie`), `admin.ts` (`isAdminUser`, `ADMIN_EMAIL` = first of `ADMIN_EMAILS`), `actor.ts` (`runAsUser`, AsyncLocalStorage; overrides `client.auth.getUser` with the admin-API user), `jwt.ts` (`mintUserJwt`, HS256, 300 s TTL), `auth-callback-error.ts`, `supabase/{server,service,client}.ts` (server client: 3 s fetch timeout, `autoRefreshToken: false`, swallows cookie writes during render).

**Clip intake** (upload → saved row): `actions.ts` `uploadClips` (service-role insert since 029; 030 dropped the user insert policy; X rejected with "X tracking isn't live yet"; `ensureCanPost` first), `clip-intake.ts` (duplicate-post check + one shared Apify author lookup), `clip-platform.ts` (`detectPlatform`, rejects look-alike hosts), `media-key.ts` (`"<platform>:<post id>"`, unique per live post, 031), `duplicate-post.ts` (`isPostTaken`, `POST_TAKEN_MESSAGE`), `clip-freshness.ts` (24 h window + 5 min skew, `applyBackfill`), `handle.ts` (`cleanHandle`, `ilikeExact`).

**Randomiser campaigns (050, #175)**: a brand uploads a pool of reels (Drive links); each member clipper holds one reel at a time and submits its post. `reel-actions.ts` (all reads/writes via `createServiceClient()` after its own auth check, because 050's tables have no user policies): `getMyReel` / `getReel` (signed-in member of an active campaign with `randomiser_enabled`; `getReel` calls the `claim_reel` RPC, tries twice because a lost race returns no row, and returns `ReelClaim` with `why` = `posted_all` / `all_taken` when there is none), `uploadReels` (campaign's brand owner only, add-only upsert ignoring duplicates), `setRandomiser` and `getReelCounts` (brand owner or admin; ownership = `campaigns → brands.owner_id`, NOT `requireBrand`, which would turn a clipper into a brand), `getReelRanking` (admin; approved clips only, latest views via `latestViewsByClip`). Pure, tested: `reel-csv.ts` (`parseReelCsv`, `MAX_REEL_ROWS = 2000`, https drive.google.com / docs.google.com only), `reel-submit.ts` (`reelLinksProblem`, `GET_REEL_FIRST`, `REEL_LINKS_RULE`), `reel-ranking.ts` (`rankReels`). Types in `reel-types.ts`. Server-only shared reads in `reel-reads.ts` (`loadHeldReel`, `countReels`, `loadReelRanking`; take a service client, no auth of their own) used by `reel-actions.ts` and the MCP tools. `uploadClips` on a randomiser campaign: link rule, then the clipper must hold a reel (else `GET_REEL_FIRST`, also shown to Discord /submit), sets `reel_id` on every row. Right before the insert it deletes the hold with `delete … returning` (one statement): no row back = another submit got there first → `GET_REEL_FIRST`, so two submits at once can't tie links to one reel; if the insert then fails the hold is put back. "Used" is derived: a reel with a live clip (pending_review/tracking/flagged); a rejection frees it with nothing to sync.

**Verification / ownership**: `verification.ts` (bio-code check, shared by website and Discord Verify; cooldown `BIO_CHECK_COOLDOWN_SECONDS`, 034; refuses any code failing `isIssuedCode` before every platform path), `account-ownership.ts` (one verified owner per handle; `isUniqueViolation` = 23505; `ISSUED_CODE`/`isIssuedCode` mirror the 047 CHECK; `codeInBio` is false for a non-issued code and is used by every platform check, YouTube included; imported with explicit `.ts` because `youtube.ts` is loaded directly by plain tests). The database issues the code since 047: `connectSocialAccount` must return the stored `verification_code`, never a locally made one. `apify.ts` (Instagram/TikTok stats + bios, `APIFY_API_TOKEN`), `youtube.ts` (`YOUTUBE_API_KEY`, returns null when missing), `approved-accounts.ts`.

**Review / status**: `clip-status.ts` (`APPROVED_STATUSES = ["tracking","flagged"]`, `requireFlagReason`, clipper-facing labels), `clip-approval.ts` (`approvalBlock`, `fillPageName`, `payoutBlock` — shared by panel, bulk, email link, Discord), `clips-overview.ts`.

**Eligibility / visibility**: `campaign-eligibility.ts` (`checkEligibility`), `eligibility.ts` (join, invites, rate tiers; `joinCampaign` tracked as `"join"`; `joinCampaignInPlace` revalidates nothing), `rate-tiers.ts` (`cleanRateTiers`: any finite multiplier > 0, no upper limit; every tier insert in `brand-actions.ts` goes through it, and the old tiers are deleted only after it passes), `campaign-visibility.ts` (036 follower gate: `isHiddenFrom`, `dropHidden`, `bestVerifiedFollowers`), `public-campaigns.ts`, `campaign-brief.ts` (`phaseOf`).

**Money — earned, owed, paid** (all pure or `db`-injected, all tested):
- `payout-math.ts`: `MIN_PAYOUT_USD = 10`, `PAYOUT_WITHIN_HOURS = 24`, `roundCents`, `payoutStep`.
- `view-cap.ts`: `DEFAULT_MAX_PAID_VIEWS = 2_000_000`, `MIN_MAX_PAID_VIEWS = 1_000`, `usableCap`, `capForViewer` (cap hidden before joining).
- `payout-request.ts` `computeRequest`: views gained since `paid_views`, priced per campaign terms, capped per post (044 `cap_kept_views`).
- `payout-owed.ts` `loadOwed` / `loadOwedByClipper` / `loadCampaignUnpaid*`: reads via `clip_view_bounds` RPC (039). `payout-views.ts`: chunked reads (`ID_CHUNK = 100`, `SNAPSHOT_PAGE_SIZE = 1000`, `readAllById` keyset paging).
- `payout-actions.ts` `requestPayout` (tracked `"payout_request"`) → `request_payout` RPC (033/044, service role only): one transaction moves `paid_views`, writes payouts + `payout_items`. `reject_payout_request` undoes exactly that.
- `payout-methods.ts` (`loadPayoutTarget`, `cleanPayoutAddress`, `maskIdentifier`; DB also checks via `check_payout_address`, 039), `campaign-payout-methods.ts` (paypal, usdt_eth, usdc_eth, upi), `payout-history.ts`, `clipper-money.ts` (`getOwed` cached per request, service role, no user-id parameter).
- Invariants: each post paid once (040 triggers `clips_refuse_paid_post` / `clips_remember_paid_post`); views past the cap earn nothing but lowering the cap never takes earned money back (044 trigger); approved statuses only; no platform fee; round with `roundCents` only at the edges the existing code does.

**Budget / brand funds**: `brand-spend.ts` (`campaignSpend` = `campaign_committed` RPC: payouts + `campaign_unpaid`; `brandSpend`), `campaign-limits.ts` (`enforceLimits`, `endCampaign`: pause + `days_left = 0` + notify brand; `updateCampaignSettings` calls `enforceLimits` after a view cap, budget cap or tier change), `earned-totals.ts` (`refreshEarnedTotals` writes `campaign_unpaid`), `budget-progress.ts` (`campaigns_earned` RPC, 045, display only), `budget-display.ts` (046 ratio; `canSeeBudgetRatio` now returns true for everyone), `admin-ledger.ts` (`admin_campaign_stats` / `clip_latest_views` in `RPC_CHUNK = 500` chunks, brand balance = top-ups − spend, `MAX_TOPUP_USD`), `admin-campaign-stats.ts`, `campaign-overview.ts` + `campaign-overview-math.ts` (overlay numbers; service role, refuses brand accounts; top earner only after the campaign ends).

**Views**: `view-scan.ts` `scanViews` (YouTube API + Apify; shared by cron and admin refresh), `admin-refresh-views.ts`.

**Reads for pages**: `db.ts` (clipper/public reads, mock fallback; `readX` returns `null` on failure vs `getX` returns what it could; `getPublicCampaigns` uses a cookie-less anon client so marketing pages stay ISR-cacheable and throws on error so ISR keeps the last good page), `brand-db.ts` (cookie client, brand-scoped), `dashboard-profile.ts`, `types.ts`, `mock.ts`.

**Admin**: `admin-actions.ts` (see `app/admin/CLAUDE.md`), `admin-db.ts`, `admin-internal.ts` (session-less notification + audit insert; notification also DMs via Discord), `admin-email.ts` (Resend emails + HMAC action links signed with `CRON_SECRET`), `admin-export.ts`, `funnel.ts`, `table-sort.ts`.

**Observability**: `flow-log.ts` (`recordFlow`, `tracked`, `later`, `recordCron`, `pruneEvents`; ≤50 stored failures per flow per 10 min; optional `ALERT_WEBHOOK_URL`), `flow-kind.ts` (user vs system classification), `failing-flows.ts`, `system-health.ts`, `page-error-action.ts` (signed-in users only).

**Discord / MCP / keys**: `discord/` and `mcp/` have their own CLAUDE.md. `api-keys.ts` (hash, role from scopes, re-check per request), `api-key-actions.ts`, `discord-invite.ts`.

**Support**: `feedback.ts` (shared types; UI says "Support", table is `platform_feedback`), `feedback-actions.ts`.

**SEO / content**: `blog-posts.tsx`, `blog/*`, `docs-articles.tsx`, `node-to-markdown.ts` (generates `/llms-full.txt` from the same JSX), `json-ld.ts` (escapes `<`), `showcase.ts`, `content.ts`, `content-options.ts`, `brand-logos.ts`, `resource-links.ts`, `safe-url.ts` (`safeHref`: block `javascript:`/`data:`; use for every user-supplied href), `tour-place.ts`, `format.ts`. Public copy in these files is scanned by `tests/site-facts.test.ts`.

## Places that must change together
- Randomiser submit platforms: `reel-types.ts` `REEL_PLATFORMS` ⇄ `reel-submit.ts` `reelLinksProblem` / `REEL_LINKS_RULE` text (used by `uploadClips`); `postPlatforms` uses the same list to hide TikTok from a randomiser campaign's card chips, overlay and brief.
- Live clip statuses in 050 `claim_reel` (`pending_review`, `tracking`, `flagged`) ⇄ `clip-status.ts` `APPROVED_STATUSES` + `pending_review`.
- Approved-status definition: `clip-status.ts` `APPROVED_STATUSES` ⇄ SQL in 042 (`campaign_stats`, `admin_campaign_stats`) and 043.
- Budget total: `brand-spend.ts` / `budget-progress.ts` ⇄ `campaign_committed` / `campaigns_earned` (033, 045).
- Payout methods: `campaign-payout-methods.ts` `PAYOUT_METHODS` ⇄ `payout_method` enum + `check_payout_address` (039) ⇄ site-facts "payouts go by UPI, PayPal, or USDT/USDC on Ethereum only".
- Clip approval: `clip-approval.ts` ⇄ `admin-actions.ts` ⇄ `app/api/admin/action/route.ts` ⇄ `discord/interactions.ts`.
- Flow names: `flow-kind.ts` `Flow` ⇄ `FLOW_LABELS` in `app/admin/system/page.tsx`.
- Rate tier rule: `rate-tiers.ts` `cleanRateTiers` ⇄ 049 CHECK `campaign_rate_tiers_sane`.
- Social handle form: `handle.ts` `cleanHandle` ⇄ 048 `social_accounts_handle_form` (both give `@` + lowercase name). Lookups stay case-insensitive (`ilikeExact`).
- Verification code format: `account-ownership.ts` `ISSUED_CODE` ⇄ `actions.ts` `CODE_ALPHABET` ⇄ 047 `social_accounts_new_code` + CHECK `social_accounts_code_format`. The regex is deliberately wider than the alphabet: 002's backfilled codes are hex and contain 0 and 1.

## Gotchas
- Server actions and route handlers get no React `cache()` dedupe (`requireBrand`'s comment relies on that).
- `createClient()` returns the `runAsUser` client when called inside the bot, so any function using it works for both website and Discord. Code that needs "the real cookie user" must not run inside `runAsUser`.
- `readX` vs `getX` in `db.ts`: `null` means "couldn't read", show it as an error, never as "none yet".
