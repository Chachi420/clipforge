# lib/mcp — read-only MCP tools, one tool set per API-key role

Transport, JSON-RPC handling and auth live in `app/api/mcp/route.ts`; keys in `lib/api-keys.ts` / `lib/api-key-actions.ts`. This folder only defines tools.

## Shape
- `tools.ts` defines the shared contract and the clipper set: `ToolDef { name, title, description, inputSchema, run(args, ctx) }`, `ToolContext { userId, db, brandId? }`, `ToolInputError` (message goes back to the model verbatim), and argument helpers `limitArg`, `enumArg`, `dateArg`, `check` (logs the DB error, throws a generic "Could not load X"), `num`, `latest` (latest `clip_metric_snapshots` row).
- `CLIPPER_TOOLS` (`tools.ts`): `get_my_profile`, `list_campaigns`, `get_campaign`, `list_my_clips`, `get_clip_history`, `get_earnings_summary`, `list_my_payouts`, `list_my_accounts`, `list_my_notifications`.
- `BRAND_TOOLS` (`brand-tools.ts`): `get_brand_overview`, `list_brand_campaigns`, `get_brand_campaign`, `list_campaign_clips`, `list_campaign_clippers`, `list_brand_topups`.
- `ADMIN_TOOLS` (`admin-tools.ts`): `admin_get_overview`, `admin_list_users`, `admin_get_user`, `admin_list_clips`, `admin_list_campaigns`, `admin_list_brands`, `admin_list_payouts`, `admin_list_brand_requests`, `admin_get_activity_log`, `admin_get_reel_ranking` (one randomiser campaign: reels and approved reel clips ranked by views, via `loadReelRanking`).
- The route picks the set from the key's role (`TOOLSETS` / `BY_NAME` in the route). A tool not in the role's set is "Unknown tool". `tools/list` advertises every tool with `readOnlyHint: true`, `destructiveHint: false`.

## Role scoping (the whole security model)
- `ctx.db` is the **service role**: RLS does not apply. Every query must scope itself:
  - clipper tools: `.eq("user_id", ctx.userId)` for own rows; campaigns/bounties mirror the public rule (`.neq("status", "pending")`) and the 036 follower gate (`isHiddenFrom` / `bestVerifiedFollowers` from `lib/campaign-visibility.ts`; a hidden campaign answers "No campaign with slug", same as a missing one).
  - brand tools: `brandId(ctx)` throws without `ctx.brandId`; campaigns are fetched through `ownCampaign(ctx, slug)` (`.eq("brand_id", …)`) before reading their clips. Clipper data is display name, handle and performance only, never emails or payout details.
  - admin tools: platform-wide, but payout addresses are passed through `mask()` and `cleanSearch()` strips `%,()*` before `ilike`/`or` filters. `UUID` regex validates ids.
- `authenticateApiKey` re-checks on every request: key not revoked, owner not suspended, brand keys need an unsuspended brand (sets `brandId`), admin keys need `isAdminUser` on the auth user fetched by id. Tools may assume the role is current.
- PostgREST filter strings built from user input (`q.or(\`name.ilike.%${s}%,…\`)`) must be sanitized first, as `list_campaigns` does (`replace(/[%,()]/g, " ")`, 60 chars).

## Adding a tool safely
1. Add a `ToolDef` to the right array; `name` must be unique within that role (admin names are prefixed `admin_`).
2. `inputSchema` with `additionalProperties: false`; parse every arg with `enumArg`/`limitArg`/`dateArg` or explicit checks that throw `ToolInputError`. Cap list sizes (`limitArg(v, default, max)`).
3. First line of `run`: derive scope from `ctx` (never from args). Select explicit columns when a table has PII (`profiles.email`, `payment_methods`, `payouts.address`).
4. Use `check(error, "thing")` after every query so DB messages are logged, not returned.
5. Read-only only. The route annotates every tool as non-destructive and the server instructions say "Nothing here can change data"; a write would need a new design (and scopes), not a new tool.
6. Return plain JSON; the route sends it as both `text` and `structuredContent`.
7. If the tool exposes money, reuse the lib math (`lib/payout-owed.ts`, `lib/brand-spend.ts`, `lib/admin-ledger.ts`) instead of summing columns.

## Randomiser campaigns (#180)
- Every campaign mapper returns `platforms` through `postPlatforms` (no TikTok on randomiser campaigns) plus `randomiser: boolean`; `list_campaigns` drops a randomiser campaign from a `platform: tiktok` filter.
- Clipper `get_campaign` adds `randomiser: { howItWorks, myReel }` (held reel via `loadHeldReel`, joined clippers only). MCP never claims a reel: that is a write (website or Discord `/reel`).
- Brand `get_brand_campaign` adds `reels: { uploaded, heldByClippersNow }` (`countReels`). Shared reads live in `lib/reel-reads.ts`.

## Known differences from the website
- Clipper `get_my_profile` / `get_earnings_summary` / `get_campaign` sum `clips.payout`. That column only moves when a payout is requested (`request_payout`, 033/044), so these report requested earnings and leave out unrequested owed money, unlike the dashboard (`withEarned` + `getOwed`).
- Clipper tools return `ratePer100kViews` and `budgetCap` in dollars for visible campaigns.
- `admin_list_payouts` accepts `status` `pending|paid` only.
- There are no tests for this folder.
