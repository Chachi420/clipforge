# app/admin — internal ops panel (single admin account set, Google sign-in)

Root CLAUDE.md covers the admin rule (`ADMIN_EMAILS` + Google identity, `lib/admin.ts` `isAdminUser`). This file is the page-by-page map.

## Gate, in three layers
1. `layout.tsx` calls `getSessionUser()` + `isAdminUser()` and `redirect("/dashboard")` for everyone else (signed-out visitors then hit the dashboard's `/login` redirect). `export const dynamic = "force-dynamic"`.
2. Every read/write in `lib/admin-actions.ts` starts with the private `requireAdmin()` (throws `"Not authorized"`), so a page that forgets its own check still can't leak data. Reads there use `adminDb()` (service role, throws when unconfigured).
3. Pages that query `adminDb()` **directly** instead of through admin-actions re-check at the top: `system/page.tsx`, `funnel/page.tsx`, `agents/page.tsx` (mints platform-wide MCP keys), `campaigns/[slug]/page.tsx` (reads `campaigns.randomiser_enabled`, which `getAdminCampaignDetail` doesn't map). Keep doing this for any new page that bypasses admin-actions.
- `export/route.ts` is a **route handler**: layouts do not wrap route handlers, so it re-checks itself and returns a plain 404 to non-admins.
- `middleware.ts` matches `/admin/:path*` only to refresh the session; it does not redirect unauthenticated users away from `/admin`.

## Pages
| Route | Shows | Data (lib) | Writes (all `await call(...)`) |
|---|---|---|---|
| `/admin` (`page.tsx`) | Queue counts + platform totals, "Export to Excel" link | `getAdminOverview()`: 12 parallel calls in one `Promise.all` (10 head counts, 1 unbounded `payouts.estimated_amount` read, `admin_active_clippers` RPC from 043); active-clippers failure renders "—" | none |
| `/admin/campaigns` | Campaign table, `?status=` filter (default pending) | `getAdminCampaigns(filter)`: `limit(500)`, stats via `campaignStatsRows` (RPC `admin_campaign_stats`, 038) reused by `getBrandLedgers` | `CampaignAdminTable`: `approveCampaign`, `rejectCampaign`, `updateCampaignRate` |
| `/admin/campaigns/[slug]` | Brief, cover, stats, brand balance, budget-ratio preview; **Reels** section (only when the randomiser is on or the campaign has reels): switch, reel counts, clips and reels ranked by approved views, one CSV per list | `getAdminCampaignDetail(slug)`; `loadReels` in the page: direct `randomiser_enabled` read + `getReelCounts`/`getReelRanking` (`lib/reel-actions.ts`, #175/#179), each fails soft so a missing 050 just hides the section | `CampaignDetailActions` (approve/reject), `BudgetRatioCard` → `setBudgetRatio` (046), `ReelRankingCard` → `setRandomiser` (turning off asks to confirm: it releases held reels). Admin never uploads reels (brand only) |
| `/admin/clips` | Review queue, `?status=` (`pending_review` default, `tracking`, `flagged`, `not_tracking`, `all`) | `getAdminClips(filter)`: `limit(500)`, latest views via `clip_latest_views` RPC (038) | `ClipReviewQueue`: `reviewClip`, `reviewClipsBulk`, `setClipHandle` |
| `/admin/clippers` | Clipper table with estimated earned / unrequested | `getAdminClippers()`: one embedded-count query + `loadOwedByClipper` (failure → null, shown as "—") | `ClipperTable`: `setClipperStatus` |
| `/admin/clippers/[id]` | One clipper: accounts, clips, payouts | `getAdminClipperDetail(id)` | inline `"use server"` form action → `call(setClipperStatus(...))` |
| `/admin/brands` | Brands, campaign/live counts, top-up totals | `getAdminBrands()` | `BrandTable`: `setBrandStatus` (suspending pauses live campaigns) |
| `/admin/users` | Profiles, role/status | `getAdminUsers()` (`limit(500)`) | `UserTable`: `updateUserRole` (cannot change own role) |
| `/admin/verifications` | Unverified social accounts | `getPendingVerifications()` | `VerificationsClient`: `approveAccount(id, followers)`, `rejectAccount` |
| `/admin/payouts` | Pending payout rows | `getPendingPayouts()` | `PayoutsClient`: `markPayoutPaid`, `rejectPayoutRequest` (cancels the whole request via `reject_payout_request`, 033) |
| `/admin/requests` | Pending brand-access requests | `getPendingBrandRequests()` | `BrandRequestQueue`: approve/reject |
| `/admin/billing` | Record brand top-ups, `?brand=` preselect | `getAllBrands()` + `getRecentTopups()` | `TopupRecorder`: `recordTopup` (`cleanTopupAmount`, max `MAX_TOPUP_USD` in `lib/admin-ledger.ts`) |
| `/admin/support` | Feedback triage, `?status=` (default `new`) | `getAdminFeedback(status)` | `FeedbackTriage`: `updateFeedback` (notifies the author; throws if the notification fails) |
| `/admin/audit` | Last 100 audit-log rows | `getAuditLog(100)` | none |
| `/admin/funnel` | 30-day sign-up → join → clip → payout funnel by first sign-in source | direct `adminDb()` reads, each capped at `MAX_ROWS = 5000`, pure math in `lib/funnel.ts` | none |
| `/admin/system` | Live dependency checks + last 7 days of non-ok `app_events` grouped by flow+reason (max 500) | `checkHealth()` (`lib/system-health.ts`) + direct `app_events` read | `RefreshViewsButton` → `refreshAllViews` (`lib/admin-refresh-views.ts`) |
| `/admin/agents` | Admin MCP keys | `listApiKeys("admin")` | `AgentAccessCard` (`createApiKey`/`revokeApiKey`) |
| `/admin/export` (route) | `.xlsx` of clippers + clients (no payout details) | `loadExportData` / `buildExportSheets` (`lib/admin-export.ts`), `write-excel-file/node`, `runtime = "nodejs"` | writes an audit-log row per export |

## Conventions specific to admin-actions
- Every mutating export is `async function x__impl(...)` + `export async function x(...args: Parameters<typeof x__impl>) { return attempt(() => x__impl(...args)); }` at the bottom of the file. The guard regex is documented in `tests/CLAUDE.md`; a different shape silently drops out of it.
- Exceptions that are **not** wrapped and throw: the `get*` readers, `notifyUser`, `insertNotification`, `logAdminAction`. Server code with its own auth (email-link route, cron) must use `insertNotificationInternal` / `logAdminActionInternal` from `lib/admin-internal.ts` instead (no session there).
- Every decision calls `logAdminActionInternal(...)` (shown at `/admin/audit`) and usually `insertNotificationInternal` (also DMs on Discord via `lib/discord/notify.ts`).
- Clip status changes go through `setClipStatus(db, id, from, patch)`, which matches on the status just read, so two tabs (or a tab and an email link) can't both act; the loser gets `CLIP_MOVED`.
- Clip approval checks live in `lib/clip-approval.ts` (`approvalBlock`, `payoutBlock`) and are shared with the email-link route and Discord buttons. Change them there, never inline.
- `revalidatePath` targets after writes cross surfaces: `/brand` layout, `/dashboard` layout, `/admin/*`. Add the matching path when a new write affects another surface.

## Performance and loading
- `loading.tsx` lives inside the admin segment on purpose (header stays, tab clicks respond at once). Never add a root `app/loading.tsx` (#46: it remounts client state after server actions).
- `.admin-shell` (layout) turns off the ambient animation and glass blur (`app/globals.css` ~line 1103). Keep admin UI on plain `Card`/tables.
- `/admin/system` sets `maxDuration = 300` because `refreshAllViews` (full `scanViews` + `enforceLimits` on active campaigns) runs inside that page's function. Any page that hosts a long server action needs its own `maxDuration`.
- Lists are capped (`limit(500)` on clips, campaigns, users). `getAdminBrands` reads `campaigns` and `brand_topups` with no limit, so it is exposed to the PostgREST 1,000-row default (see migration 038 for why that matters).
- `searchParams` is typed as a `Promise` in `campaigns/page.tsx` and `clips/page.tsx` but as a plain object elsewhere. This is Next 14.2: it is a plain object and `await` just passes it through. Don't copy the Promise typing into new pages.

## Email-link twin
`app/api/admin/action/route.ts` performs the same decisions (approve/reject clip, account, brand request, campaign; record top-up; mark payout paid) without a session. When you change an admin decision's rules, change both places or move the rule into a shared lib module first.
