# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

ClipForge (public brand: **Wondeed**) is a pay-per-view clipping marketplace. Brands fund campaigns; clippers post short clips on their own social accounts and earn per approved, tracked view. Next.js 14 App Router + TypeScript + Tailwind, Supabase (Postgres, Auth, RLS, Storage), deployed on Vercel (`icn1`). The website, a Discord bot, and an MCP server all share one set of server actions.

## Commands

```bash
npm run dev                          # http://localhost:3000
npx tsc --noEmit                     # type check (CI runs this + npm test)
npm test                             # node --test "tests/**/*.test.ts" (Node 24+, native TS stripping)
node --test tests/payout-math.test.ts   # one test file
node --test --test-name-pattern="rounds to cents" tests/payout-math.test.ts   # one test
npm run check:seo [url]              # live SEO/copy check against a running site
bash scripts/db.sh start|stop|status|psql|reclone   # local Docker copy of prod (read-only clone)
```

- **Never run `next build` while `npm run dev` is up**: it corrupts `.next`. Verify with `tsc` instead.
- There is no jest/vitest. Tests use `node:test` + `node:assert/strict` and import source files directly with `.ts` extensions, so **any module a test imports must use relative imports with explicit `.ts` extensions and no `@/` alias or Next-only APIs**. That is why logic is pulled out of `"use server"` files into pure modules (`lib/payout-math.ts`, `lib/view-cap.ts`, `lib/budget-progress.ts`, …) and tested there.
- Without Supabase env vars the app runs in **demo mode** on `lib/mock.ts`; actions throw "Demo mode".

## Architecture

### Route surfaces (`app/`)
- `/` (renders the clipper landing, `app/clip/page.tsx`), `/brands`, `/campaigns`, `/blog`, `/docs`, `/faq`, `/tools`, … are public marketing pages. Their copy is checked by `tests/site-facts.test.ts`.
- `/dashboard/*`: clipper app. `/brand/*`: brand app. `/admin/*`: admin panel (gate in `app/admin/layout.tsx`).
- `app/api/`: `cron/scan-clips` (02:00 UTC) and `cron/enforce-limits` (04:00 UTC) per `vercel.json`; `discord/interactions` (bot webhook); `discord/linked` (bearer `DISCORD_LISTENER_SECRET`, for `bot-listener/`); `mcp` (JSON-RPC MCP server, bearer `wnd_…` keys); `admin/action` (HMAC-signed email links: GET confirms, POST acts); `health`; `contact`.
- `middleware.ts` runs only on `/?code=…`, `/dashboard/*`, `/admin/*`, `/login`, `/brand/*` (see `config.matcher`). It refreshes the Supabase session, forwards stray `?code=` to `/auth/callback`, sets `x-pathname`/`x-search`, and sends signed-out `/dashboard` and `/brand` visitors to login. The Discord connect gate itself runs in `app/dashboard/layout.tsx` using those headers (`lib/discord/connect-gate.ts`).
- `app/auth/dev-login/route.ts` is a local-only login for the prod clone (`?as=clipper|brand|<email>`). It returns 404 unless it's not production, the Supabase URL is localhost and the service key is set.

### Data access (`lib/`) — which Supabase client
- `lib/supabase/server.ts` `createClient()`: cookie session (RLS applies). If called inside `runAsUser()` (`lib/actor.ts`, AsyncLocalStorage), it returns a client authenticated by a minted user JWT instead. This is how the Discord bot runs the **same** server actions as the website with the same RLS.
- `lib/supabase/service.ts` `createServiceClient()`: service role, returns `null` when unconfigured (cron, MCP, bot).
- `lib/admin-db.ts` `adminDb()`: service role, throws when unconfigured. Admin-only paths.
- Reads: `lib/db.ts` (clipper/public, mock fallback, `react` `cache()`), `lib/brand-db.ts`, admin reads inside `lib/admin-actions.ts`.
- Writes are server actions: `lib/actions.ts` (clipper), `lib/brand-actions.ts`, `lib/admin-actions.ts`, `lib/payout-actions.ts`, `lib/feedback-actions.ts`, `lib/api-key-actions.ts`.

### Server-action conventions
- Client-facing actions wrap their body in `attempt()` (`lib/action-result.ts`) and return `ActionResult<T>`. Production Next.js hides thrown messages, so failures travel as data; callers unwrap with `call()`. `tests/action-result.test.ts` enforces this across action modules.
- Critical flows are wrapped in `tracked()` (`lib/flow-log.ts`) → `app_events` table, shown at `/admin/system` and read by `/api/health`.
- `"use server"` files may only export async functions. Shared constants/types live in plain modules (e.g. `admin-db.ts`, `action-result.ts`).

### Auth and roles
- Admin = signed-in email is in `ADMIN_EMAILS` (comma list, first is primary) **and** a Google identity (`lib/admin.ts` `isAdminUser`). `profiles.role = 'admin'` grants nothing. Every admin action re-checks (`requireAdmin` in `lib/admin-actions.ts`).
- Clipper sign-in is Google; Discord is a linked account (connect step), see `lib/discord/link.ts`.
- Brand vs clipper is `profiles.role`; brand pages use `lib/brand-db.ts`.

### Money model (the area most likely to break)
- Earned = approved, tracked views × campaign rate, capped per post (`lib/view-cap.ts`, default 2M) and by campaign budget (`lib/budget-progress.ts`, `lib/brand-spend.ts`). Each post is paid once (migration 040). Counts use approved statuses only (`lib/clip-status.ts` `APPROVED_STATUSES`). No platform fee.
- Owed/payout math: `lib/payout-owed.ts`, `lib/payout-request.ts`, `lib/payout-math.ts` (`MIN_PAYOUT_USD = 10`, `roundCents`). Brand balances/top-ups: `lib/admin-ledger.ts`.
- Views come from Apify/YouTube scans (`lib/view-scan.ts`, `lib/apify.ts`, `lib/youtube.ts`) and admin "Refresh views now" (`lib/admin-refresh-views.ts`), which also ends campaigns at their budget cap.
- Rates are private on **unauthenticated** surfaces (marketing pages, `/campaigns`, llms files) by decision; public pages show estimated earned and budget as a percent. Signed-in surfaces (dashboard, MCP clipper tools, Discord `/campaigns`) do show the rate. Don't "fix" those without asking.
- Cash-out invariants (details in `lib/CLAUDE.md`): `request_payout` RPC is service-role only and writes `payout_items` in one transaction; each post is paid once (`paid_posts`, migration 040); approved statuses are `tracking` and `flagged`.

### Discord and MCP
- `lib/discord/interactions.ts` handles every slash command/button/modal and calls the same actions inside `runAsUser()`. `lib/discord/notify.ts` posts announcements; `commands.json` + `scripts/discord-setup.mjs` register commands.
- `bot-listener/` is a separate long-running Node process (own bot token) that nudges unconnected users; not deployed on Vercel.
- `lib/mcp/{tools,brand-tools,admin-tools}.ts`: read-only tools scoped to the API key owner's role (`lib/api-keys.ts`).

### Environment (see `.env.example`)
| Var | Unset means |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | demo mode (mock data, actions throw) |
| `SUPABASE_SERVICE_ROLE_KEY` | admin panel, cron, MCP, clip upload fail |
| `ADMIN_EMAILS` | admin panel locked for everyone (first entry = primary, gets emails) |
| `CRON_SECRET` | cron returns 503, **and** admin email links can't be signed (same key) |
| `SUPABASE_JWT_SECRET` | Discord bot can't act as users |
| `DISCORD_*` (app, key, token, guild, channels, roles) | bot / notifications off. `bot-listener/` uses its **own** `DISCORD_BOT_TOKEN` value, never the website's |
| `DISCORD_LISTENER_SECRET` | `/api/discord/linked` returns 401 |
| `APIFY_API_TOKEN`, `YOUTUBE_API_KEY` | no Instagram/TikTok or YouTube views/verification |
| `RESEND_API_KEY` | no admin emails |
| `NEXT_PUBLIC_SITE_URL` | signed links default to `https://wondeed.com` |
| `ALERT_WEBHOOK_URL` | no instant failure alerts |

### CI and ops
- `.github/workflows/ci.yml`: `npx tsc --noEmit` + `npm test` on Node 24 for PRs and `main`.
- `.github/workflows/monitor.yml`: polls `https://wondeed.com/api/health` at :07 and :37 and opens/closes a GitHub issue.
- Vercel deploys `main`. `DISCORD_SETUP.md` covers bot setup.

### Database
- `supabase/migrations/NNN_*.sql` are **applied to prod by hand** (SQL editor), not by CI. A merged PR whose migration isn't run yet breaks prod. Say which migration must run, and in what order relative to deploy.
- RLS is the main authorization layer for clipper/brand writes; migrations 021/030/041 lock user-writable columns and make some inserts service-only.
- `scripts/prod-schema.sql` is a catalog query that rebuilds the live schema as DDL (not a stored snapshot); `scripts/clone-prod.py` uses it to build the local clone.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues on Chachi420/clipforge, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `CONTEXT.md` and `docs/adr/` at the repo root (created on demand). See `docs/agents/domain.md`.

### Track every gap

When you find something missing, broken, or promised but not built, however small, and you aren't fixing it in the current change, open a GitHub issue for it before you finish. Search open issues first, and include the evidence (`file:line` or the live URL) and what done looks like. Never put exploit details for an unfixed problem, secrets, or personal data in an issue. Tell the maintainer directly instead.

### Keep the CLAUDE.md files current (every PR)

Before opening any PR, update the CLAUDE.md files for every folder the PR touches (and this root file when commands, env vars, routes, migrations or a cross-cutting rule change). This includes a new or renamed module, function or env var; a changed auth check, money rule, migration or run order; or a gotcha found along the way. Delete lines that are no longer true. Check claims against the code; don't guess. In the PR body, list which CLAUDE.md files changed, or say "CLAUDE.md: no change needed" and why. Module files live in `app/admin`, `app/dashboard`, `app/brand`, `app/api`, `lib`, `lib/discord`, `lib/mcp`, `components`, `supabase`, `tests` and `bot-listener`.

### Public copy must match the product

`tests/site-facts.test.ts` compares public pages with the code, and `npm run check:seo [url]` checks a running site. Run both after changing public pages. When a product rule changes, update the copy and the fact together.
