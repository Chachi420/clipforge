# app/api — route handlers (no layout, no session gate: each route authenticates itself)

Route handlers are not wrapped by any `layout.tsx` and `middleware.ts` does not match `/api/*`. Every route below decides its own auth. Keep it that way: the first lines of a handler must reject unauthenticated callers before any DB read.

| Route | Methods | Auth | Delegates to | Side effects |
|---|---|---|---|---|
| `cron/scan-clips` | GET | `Authorization: Bearer ${CRON_SECRET}`; **fails closed** with 503 when `CRON_SECRET` is unset | `scanViews` (`lib/view-scan.ts`) | At UTC hour 2 only: decrements `campaigns.days_left` on active campaigns and pauses at 0 (hour check stops a hand-run from taking an extra day). Writes `clip_metric_snapshots`. Then `later(recordCron("cron_scan"))` + `later(pruneEvents())` (30-day `app_events` prune) |
| `cron/enforce-limits` | GET | same Bearer `CRON_SECRET`, fails closed | `enforceLimits(supabase, null)` (`lib/campaign-limits.ts`) | Refreshes `campaign_unpaid`, ends campaigns at budget cap or brand funds; responds 500 if any campaign errored so the run shows as failed. `recordCron("cron_limits")` |
| `admin/action` | GET, POST | HMAC token `t` (`verifyAdminAction`, `lib/admin-email.ts`), signed with **`CRON_SECRET`**, 7-day TTL, `timingSafeEqual`. No session | own `doClip`/… helpers + `lib/clip-approval.ts`, `lib/account-ownership.ts`, `lib/brand-spend.ts`, `lib/discord/notify.ts` | GET renders a confirm page only (email scanners must not act). POST (`t` in form body) performs: approve/reject clip, account, brand request, campaign; `record_topup`; `mark_payout_paid`. Every action re-checks current DB state ("already handled"), logs via `logAdminActionInternal` with actor `"<ADMIN_EMAIL> (email link)"`, notifies via `insertNotificationInternal`. HTML is hand-built: every interpolated value goes through `escHtml` |
| `discord/interactions` | POST | Ed25519 over `timestamp + rawBody` (`verifyDiscordRequest`, `lib/discord/verify.ts`) with `DISCORD_PUBLIC_KEY`; 401 on failure | `planInteraction` (`lib/discord/interactions.ts`) | Answers within Discord's 3 s with `plan.immediate`; the rest runs in `waitUntil` and edits the original reply (`editOriginal`). Background failures go to `recordFlow({ flow: "discord_bot" })`. `runtime = "nodejs"`, `maxDuration = 300` |
| `discord/linked` | GET | `Authorization: Bearer ${DISCORD_LISTENER_SECRET}`, constant-time compare (`lib/discord/linked-check.ts`); 401 when the env is unset | `userIdForDiscord` (`lib/discord/link.ts`) | Read-only `{ linked: boolean }` for `bot-listener/`. `?id=` must match `/^\d{5,25}$/`. A failed DB read returns 503, never `linked: false` |
| `mcp` | POST (GET/DELETE → 405, OPTIONS → 204) | `Authorization: Bearer wnd_…` → `authenticateApiKey` (`lib/api-keys.ts`): SHA-256 lookup, revoked/suspended rejected, role re-checked every request | `CLIPPER_TOOLS` / `BRAND_TOOLS` / `ADMIN_TOOLS` (`lib/mcp/`) | Stateless JSON-RPC 2.0, batches of 1–20. `tools/call` runs the tool with a service-role client and `{ userId, brandId }`. Tool errors return `isError: true` results, not protocol errors. CORS `*` (bearer auth, no cookies). Stamps `api_keys.last_used_at` at most once a minute |
| `health` | GET | public | `checkHealth()` (`lib/system-health.ts`) | One real run per minute per instance (module-level `last` promise). 200/503, names only; reasons are at `/admin/system`. `Cache-Control: no-store` |
| `contact` | POST | public; `company` honeypot silently accepted and dropped | cookie `createClient()` insert | Inserts into `contact_messages` (RLS insert-only policy is the boundary). Length caps `MAX_NAME/EMAIL/MESSAGE/TOPIC`, basic email regex |

`app/admin/export/route.ts` and `app/auth/callback/route.ts` are route handlers too but live outside `app/api/`.

## Conventions
- **Cron**: both routes wrap the real work in `run()` and record every non-401 response with `recordCron`, so a job that stops working shows on `/admin/system` and in `/api/health`. Schedules live in `vercel.json` (`0 2 * * *`, `0 4 * * *`). Vercel Cron sends the Bearer header automatically when `CRON_SECRET` is set.
- `CRON_SECRET` has two jobs: cron auth and the admin email-link HMAC key. Rotating it invalidates every outstanding email link.
- Background work: use `later()` (`lib/flow-log.ts`) or `waitUntil` from `@vercel/functions` wrapped in try/catch (it throws outside Vercel). Never leave an un-awaited promise without one of them; the function freezes after the response.
- Long work needs `export const maxDuration = 300` on the route (cron routes, Discord interactions).
- Service role in routes: `createServiceClient()` (returns null → respond 503) for cron/MCP/bot; `adminDb()` (throws) only in the admin email-link route.

## Adding a route
1. Authenticate first (secret compare with `timingSafeEqual`, as `lib/discord/linked-check.ts` does; note the two cron routes still use plain `!==`, a known gap; or signature, or key lookup) and fail closed when the secret env is missing.
2. Validate every input shape before touching the DB.
3. Put the logic in `lib/` (pure where possible, so `node --test` can cover it, e.g. `lib/discord/linked-check.ts` takes `secret` and `lookup` as arguments).
4. If it is a flow clippers depend on, record it with `recordFlow`/`tracked` and add the flow to `lib/flow-kind.ts` + `FLOW_LABELS` in `app/admin/system/page.tsx`.
