# app/dashboard — clipper app (signed-in clippers; brands and admins are sent elsewhere)

## Who gets in (`layout.tsx`)
- `middleware.ts` already redirects signed-out visitors to `/login?next=<path>` (no `next` for bare `/dashboard`).
- Layout: `getSessionUser()`; `isLive() && !user` → `/login`. Reads `getDashboardProfile(user)`, `getPayoutDestination()`, `getUnreadNotificationCount()` in one `Promise.all` (the bell failing renders `null`, not 0).
- `profile.role === "brand"` → `/brand`. Admins are redirected to `/admin` by `page.tsx` (home), not by the layout.
- Discord connect gate: `connectRedirect()` from `lib/discord/connect-gate.ts`, fed by middleware headers `x-pathname` / `x-search` and the `SKIP_COOKIE` (`wd_discord_later`, 7 days, path `/dashboard`). It is skipped when the request has a `next-action` header (a server action re-rendering the layout must not navigate the user away) and for admins. Never gated: `/dashboard/connect-discord`, `/dashboard/settings`. A failed profile read gives `role: null`, which never gates.
- The gate only nudges on full page loads (layouts don't re-run on client navigation). The real posting rule is `ensureCanPost` in `lib/discord/link.ts`, called by `uploadClips`.

## Request-scoped caching you must keep
- `getSessionUser` (`lib/auth.ts`), `getDashboardProfile` (`lib/dashboard-profile.ts`), `getOwed` (`lib/clipper-money.ts`), `readPayoutMethods`, `getProfileRow`, `getProfile`, `getClipActivity` (`lib/db.ts`) are React `cache()` wrappers, so the layout and page share one read. `cache()` keys on arguments: pass the same `user` object from `getSessionUser()`, not a copy.
- `getOwed()` takes no user id on purpose (it reads the session and uses the service role). It is the slowest read (prices every tracking clip): `page.tsx` kicks it off with `void getOwed()` and renders it behind `<Suspense fallback={<PayoutCardLoading />}>` in `Earnings`; `payments/page.tsx` does the same.
- `next.config.js` sets `experimental.staleTimes.dynamic = 60`: client navigations reuse a visited page for up to a minute. A write that doesn't `revalidatePath` (e.g. `joinCampaignInPlace`) must update the UI locally and `router.refresh()` itself (see `components/CampaignGrid.tsx` `markJoined` / `refreshAfterJoin`).

## Pages
| Route | Data | Notes |
|---|---|---|
| `/dashboard` | `readCampaigns(userId)` (null = read failed, shown as such, never "none"), `getFundedBrandIds`, `readUserPayouts`, `readUserClips({limit: 5})`, `countFlaggedClips` | Up to 12 campaigns (joined active, else joinable). `DashboardTour`, `UploadClipsButton` (links to the campaign page; the upload itself never runs here) |
| `/dashboard/campaigns` | `readCampaigns(user?.id)` | `CampaignsExplorer`; banner hidden by `BANNER_COOKIE` (`lib/content.ts`) |
| `/dashboard/campaigns/[slug]` | `getCampaign(slug, userId)` (throws on read failure → error page), then `readBounties`, `readUserClips`, `readUserPayouts`, `checkEligibility` in parallel | `maxDuration = 300`: `uploadClips` runs in this page's function and waits on Apify. `?upload=1` opens the upload dialog. Randomiser campaigns (`campaign.randomiserEnabled`, #175): joined + active renders `components/ReelPanel.tsx` under the facts, and `CampaignDetail` (`randomiser` prop) drops Upload clips, the phone bar and the `?upload=1` dialog |
| `/dashboard/clips` | `readUserClips`, `readUserSocialAccounts`, `readCampaigns`, `getDashboardProfile`, `getOwed` | `?status=` / `?clip=` parsed by `lib/clips-overview.ts` (`parseStatuses`) |
| `/dashboard/accounts` | `getUserSocialAccounts` | `maxDuration = 300`: `verifySocialAccount` (Instagram bio check via Apify, up to 4 min) runs here. Not in the side nav; reached from Clips / campaign pages |
| `/dashboard/payments` | `readUserPayouts`, `readPayoutMethods`, `readLastRefusal`, `getOwed` | Shows the unmasked destination (`destinationOf` with identity); every other page uses masked `getPayoutDestination()` |
| `/dashboard/notifications` | `notifications` table via cookie client | `force-dynamic`; `MarkRead` calls `markAllNotificationsRead()` on mount without revalidating (the page keeps its "New" markers this visit) |
| `/dashboard/settings` | `getProfile`, `getClipActivity` | `?discord_error=` from `/auth/callback`, rendered as text, sliced to 200 chars |
| `/dashboard/support` | `getMyFeedback()` | `force-dynamic` |
| `/dashboard/agents` | `listApiKeys()` (clipper role) | MCP keys |
| `/dashboard/teams` | `getUserTeams` | Hidden from nav (`components/Sidebar.tsx` comment); page still routable |
| `/dashboard/connect-discord` | `getDashboardProfile` | Already linked → `redirect(next)`. `?next=` is sanitized by `afterConnect()` / `dashboardPath()` (rejects `//` and non-`/dashboard` targets) |

## Local server actions
- `connect-discord/actions.ts` `skipConnect(formData)`: sets the httpOnly skip cookie and redirects through `afterConnect`. Form action, returns `void` (not `ActionResult`).
- `notifications/actions.ts`: `getUnreadNotificationCount` (throws on read error so a failure never looks like an empty inbox), `markAllNotificationsRead`. Both are plain `"use server"` exports, outside the `attempt()` guard; they use the cookie client (RLS).
- `_components/Greeting.tsx` is the only route-private component; shared UI lives in `components/`.

## Gotchas
- Demo mode: `isLive()` false → pages render mock data; several pages fall back to `user?.id ?? ""`. Keep those fallbacks when editing.
- Anything that needs a long server action must set `maxDuration` on the page that hosts the button, not on the action module.
- Earned money shown to clippers comes from `getOwed()` / `lib/payout-owed.ts`. Never recompute it in a page.
