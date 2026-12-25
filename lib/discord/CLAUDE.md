# lib/discord — Discord bot (interactions webhook), account link, role sync, notifications

All of this runs inside the Vercel app. The always-on listener is separate (`bot-listener/`). Config is env-only (`config.ts`: `DISCORD_APP_ID`, `DISCORD_PUBLIC_KEY`, `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID`, `DISCORD_CHANNEL_{CAMPAIGNS,CLIP_FEED,ADMIN_REVIEW}`, `DISCORD_ROLE_{CLIPPER,VERIFIED,BRAND}`); `discordEnabled()` = token + guild set. Server-only: never import from a client component.

## Request path
`app/api/discord/interactions/route.ts` → `verifyDiscordRequest` (`verify.ts`, Ed25519 over `timestamp + rawBody`, raw SPKI prefix, hex-format checks) → `planInteraction(i)` (`interactions.ts`) → `Response.json(plan.immediate)`; `plan.work` runs under `waitUntil` and its payload replaces the deferred reply via `editOriginal` (`rest.ts`).

`planInteraction` decides the immediate answer:
- type 1 → PONG; type 4 → autocomplete choices (answered inline, no deferral).
- Buttons that must open a modal answer with it immediately: `adm:acct:approve:<id>` (follower count) and `adm:camp:reject:<id>` (reason). Their submits come back as `admm:…`.
- Components whose ids start `adm:`, `admm:`, `brand:` → `DEFERRED_UPDATE` (edits the message the button is on; errors render via `withStatus`). Everything else → `DEFERRED_MESSAGE`, ephemeral except `/leaderboard`.
- Inside `work`, `markInGuild()` flips `profiles.discord_in_guild` to true for interactions from our guild, then `runCommand` (slash) or `runComponent` (buttons/selects/modals).

## Acting as the user (the core rule)
- `asLinked(du, fn)`: `userIdForDiscord(du.id)` (throws on DB failure, so "couldn't read" never shows as "not linked") → `botActingConfigured()` (needs `SUPABASE_JWT_SECRET` + service key + public URL/anon key) → `runAsUser(userId, fn)` (`lib/actor.ts`).
- Inside `runAsUser`, `createClient()` returns a client with a minted 300 s HS256 user JWT, so the website's own server actions (`lib/actions.ts`, `lib/admin-actions.ts`, `lib/payout-actions.ts`, …) run with the same RLS and triggers. `getUser()` is overridden to return the admin-API user (with identities), which is what lets `isAdminUser` work for the `/admin` command and `adm:` buttons.
- The bot must contain no business rules. Call the action, unwrap with `call()`, format the result. Lazy imports (`actions()`, `admin()`, `brandActs()`, `db()`, `brandDb()`) keep the route cold-start small and let tests stub modules.
- Brand tools use `requireExistingBrand(uid)` rather than `requireBrand()`, because `requireBrand()` would turn any account into a brand.
- Admin tools are not hidden by Discord permissions; they are protected only by `requireAdmin()` inside each admin action running as the linked user.

## Commands and component ids
- Slash commands (`commands.json`): `link`, `campaigns`, `join`, `reel`, `submit`, `clips`, `earnings`, `accounts` (`list`/`connect`), `payout-method` (`list`/`add`), `notifications`, `profile`, `leaderboard`, `admin` (`overview`/`clips`/`verifications`/`campaigns`/`payouts`/`brand-requests`), `brand` (`stats`/`campaigns`). Router: `runCommand` switch.
- Component `custom_id`s are `:`-joined; first part routes in `runComponent`: `join:<campaignId>`, `joinsel`, `verify:<accountId>`, `payreq:<methodId>`, `pay:default`, `pay:remove`, `brand:…`, `adm:<kind>:<verb>:<id>`, `admm:…` (modal submits). A new button must use a prefix `runComponent` routes and, if it edits its own message, be added to the `updatesMessage` prefixes.
- Registering: `scripts/discord-setup.mjs` (reads `.env.local`; creates roles/channels if missing, registers `commands.json`, `--replace-commands` to overwrite another bot's). Changing `commands.json` does nothing until that script runs against the real guild. `tests/discord-setup.test.ts` runs it against `tests/helpers/fake-discord.mjs`.

## Randomiser campaigns (#175, #180)
- `/reel <campaign>` (`cmdReel`): shows the held reel (`getMyReel`) or claims one (`getReel`), the same `lib/reel-actions.ts` code as the website, inside `runAsUser`. No reel → `why` message (`posted_all` / `all_taken`). Ephemeral embed with Open reel (Drive) + Open campaign buttons. Autocomplete for `reel` lists only joined campaigns with `randomiser_enabled`.
- `/submit` resolves the campaign first (`resolveCampaignId` returns `id, name, slug, randomiser_enabled`); on a randomiser campaign it skips the picked-platform check so one command carries a reel's Instagram + YouTube links. `uploadClips` enforces max 1 + 1 and the held reel (`GET_REEL_FIRST` now also points to `/reel`).
- `/campaigns` and `announceCampaign` list platforms through `postPlatforms` (no TikTok on randomiser campaigns); `/campaigns` marks them `🎲 reels`.
- `/reel` exists in `commands.json` only after `scripts/discord-setup.mjs` runs against the real guild.

## Link and roles (`link.ts`)
- `syncDiscordIdentity(user, { providerToken, signedInBefore }, intent)` is called from `app/auth/callback/route.ts`. It never throws (returns a user-facing message or null). A Discord identity is attached only when this trip's provider token resolves to the same Discord id (`getTokenUserId`) **and** the browser was already that user or the Discord verified email equals the account email. Returns `DISCORD_TAKEN` if another profile holds the id. Clippers are auto-added to the guild with the clipper role (`addGuildMember`); brands are not.
- `discord_*` profile columns are service-role-only (migration 023); every write here uses `createServiceClient()`.
- `ensureCanPost(userId)`: live re-check of guild membership via `refreshGuildMembership`; throws "Link your Discord…" / "Join the Wondeed Discord server…". `uploadClips` calls it. This is now the only gate: the DB trigger `clips_require_discord` (023) skips `auth.uid() is null`, and since migration 030 every clip insert is service-role, so the trigger never fires for uploads.
- `syncMemberRoles(userId)`: clipper role for non-brands, verified role when the user has ≥1 verified social account, brand role for brands; adds/removes to match.
- `connect-gate.ts` is pure (imported by `middleware.ts` with `.ts`): `connectRedirect`, `dashboardPath` (open-redirect guard), `afterConnect`, `SKIP_COOKIE`.
- `linked-check.ts` `answerLinked(request, secret, lookup)`: pure handler behind `/api/discord/linked` for the listener.

## Outbound (`notify.ts`, `rest.ts`, `ui.ts`)
- Everything in `notify.ts` is best-effort and never throws: work goes through a local `later()` (`waitUntil` with catch). A Discord outage must not fail a website action.
- `notifyDiscordUser` is called by `insertNotificationInternal` (`lib/admin-internal.ts`) for every website notification: DMs the user, then re-syncs roles for `account_verified`, `account_rejected`, `brand_approved`.
- `adminReview*` post to `#admin-review` with Approve/Reject buttons (`adm:` ids). `announceCampaign` (only if still `active`) and `announceClipApproved` post publicly.
- `rest.ts` `discordApi`: 8 s abort, up to 3 tries on 429 honoring `retry_after` (capped 3 s), `allowed_mentions: { parse: [] }` (`NO_PINGS`) on every message it sends, interaction edits included. Interaction follow-ups (`editOriginal`, `followUp`) use the interaction token, not the bot token.
- `ui.ts`: embed/button builders, `EPHEMERAL = 64`, `money`, `num`, `site(path)` (absolute URL from `siteUrl()`).

## Tests
`tests/discord.test.ts`, `discord-flows.test.ts` (real handlers with `tests/helpers/discord-stubs.ts`, which stubs `../actor`, `./link`, `./rest`, `../supabase/service`, `../db`, `../actions` (`connectSocialAccount`, `uploadClips`), `../reel-actions`, `../admin-actions`, `../payout-actions`, `../payout-owed`, `@vercel/functions` via `globalThis.__stubs`), `discord-link-proof.test.ts`, `discord-listener.test.ts`, `discord-payout-hint.test.ts`, `discord-setup.test.ts`, `discord-go.test.ts`, `connect-gate.test.ts`. When `interactions.ts` gains an import of a module that touches Supabase/Next, add it to the `STUBBED` map in `discord-stubs.ts` or the flow tests will try to load it for real.

## Gotchas
- Discord allows 3 s for the first answer; anything slower must be in `work`. Deferred work can run up to the route's `maxDuration = 300`, while the minted JWT lives 300 s from `runAsUser` start.
- Admin-review and announcement messages show `rate_per_100k` and budget dollars (`announceCampaign`, `cmdCampaigns`), which public web pages deliberately do not.
