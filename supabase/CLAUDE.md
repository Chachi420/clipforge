# supabase — SQL migrations (applied to prod by hand) and the demo seed

Root CLAUDE.md says migrations are run by hand in the Supabase SQL editor, not by CI. This file covers how they are written and what the app depends on.

## Numbering and file conventions
- `migrations/NNN_snake_case.sql`, three digits, next free number (latest: `050_reel_randomiser.sql`). A follow-up that must run at a *different time* than its parent gets a letter suffix: `044b_apply_default_view_cap.sql` runs **after** the 044 code is deployed, 044 runs **before**.
- Every file opens with a comment block: number + what it does, why, and an explicit **run order relative to deploy** ("Run it BEFORE deploying the code…", "Run this AFTER…", "RUN IT AGAIN after…" in 031). Copy that habit; the PR must repeat it.
- Every file is idempotent ("Safe to re-run"): `add column if not exists`, `create or replace function`, `drop policy if exists` before `create policy`, `drop trigger if exists` before `create trigger`, constraints guarded by `do $$ … if not exists (select 1 from pg_constraint …)`.
- Multi-step changes are wrapped in `begin; … commit;` (029, 031–034, 040, 044, 044b; 040/044/044b also set `lock_timeout`).
- A migration that may hit existing bad rows says so and prints the query to find them (031, 032, 034, 041).
- Don't add a column with a default when existing rows must not get it through a trigger-less backfill; 044 adds the column, then sets the default in a second statement on purpose.
- `seed.sql` is a 33-line demo seed (two campaigns + bounties) and predates many columns; it is not a fixture for tests.
- `scripts/prod-schema.sql` is a **catalog query** that rebuilds the live schema as DDL (used by `scripts/clone-prod.py` / `bash scripts/db.sh reclone`), not a stored schema snapshot. Check a migration against the local clone (`bash scripts/db.sh psql`) before asking for it to run on prod.

## Authorization patterns
- **RLS per table, split by verb.** 013 replaced `for all` profile policies with select/insert/update; 021 did the same for clips, social_accounts, campaign_members, campaigns, brands, bounties, brand_requests. Never reintroduce a `for all using (owner = auth.uid())` policy: it lets a user rewrite any column of their own rows through the REST API.
- **Column locks by trigger, keyed on `auth.uid()`.** The service role carries no JWT, so `auth.uid() is null` means "server code"; a signed-in session (including the Discord bot's minted JWT) has it set. Pattern (021, 041, 046):
  ```sql
  if auth.uid() is not null and new.col is distinct from old.col then raise exception '…'; end if;
  ```
  Locked today: `profiles.role` → admin and `profiles.status` (013, relaxed by 017 so self-promotion to `brand` works), `profiles.discord_*` (023), social account verification fields and `bio_checked_at` (021/034), plus `verification_code` and `verification_requested_at` (047; on user inserts the trigger `social_accounts_issue_code` replaces both, and CHECK `social_accounts_code_format` requires `^CF-?[A-Z0-9]{6}$` for every writer), campaign fees/status transitions/insert defaults (`enforce_campaign_transition_rules`, `campaigns_insert_defaults`), live bounty rates (`bounties_lock_live_rates`), brand admin fields (`brands_lock_admin_fields`), brand request review (`brand_requests_lock_review`), `campaigns.slug` (041), `campaigns.budget_display_ratio` (046).
  Not a lock but a rewrite: since 048 the trigger `trg_social_accounts_handle_form` stores every `social_accounts.handle` as `social_accounts_handle_form(handle)` (`'@' || lower(...)`) for every writer. It sorts before `…_lock_verification`, so a case-only edit of a verified handle is a no-op, not an error.
- **Rate tiers stay user-editable by decision** (#152, 25 Dec 2026): brands keep 015's `for all` policy on `campaign_rate_tiers`, also on live campaigns, and a change reprices every unpaid view. 049's CHECK `campaign_rate_tiers_sane` only requires `0 < multiplier < 'Infinity'` (which also rules out NaN) and `min_followers >= 0`; no upper limit.
- **Service-only tables/inserts.** 030 dropped the clip insert policy: only the service role (`uploadClips`) creates clips. `app_events` (037), `paid_posts` (040), `campaign_reels` and `reel_holds` (050), `payout_items` and `campaign_unpaid` (033) have RLS on with no user policies and `revoke all … from anon, authenticated`. `clip_metric_snapshots` and `payout_cycles` are service-write only (006).
- **RPCs**: `security definer` functions set `search_path = public` (some add `pg_temp`), then `revoke all on function … from public, anon, authenticated` and `grant execute … to service_role` (033, 038, 040, 043, 045). `create or replace` keeps existing grants (042 relies on this). Only `set_default_payout_method` is explicitly granted to `authenticated` (039). Functions that never got a revoke (e.g. `campaign_stats`) keep Postgres's default `EXECUTE` for `PUBLIC`.
- Storage: `campaign-covers` bucket (028), uploads only into a folder named after `auth.uid()`.

## Database objects the app calls
| Object | Migration | Called from |
|---|---|---|
| `request_payout`, `reject_payout_request` | 033 (request_payout redefined in 044) | `lib/payout-actions.ts`, `lib/admin-actions.ts` |
| `campaign_committed` | 033 | `lib/brand-spend.ts` (`brandSpend` sums it per campaign), `lib/budget-progress.ts` |
| `clip_view_bounds`, `set_default_payout_method`, `check_payout_address` trigger | 039 | `lib/payout-owed.ts`, `lib/payout-views.ts`, `lib/actions.ts` |
| `admin_campaign_stats`, `clip_latest_views` | 038 (counts fixed in 042) | `lib/admin-ledger.ts` |
| `campaign_stats` | 001, 042 | `lib/campaign-overview.ts` |
| `admin_active_clippers` | 043 | `getAdminOverview` (failure shows "—") |
| `campaigns_earned` | 045 | `lib/budget-progress.ts` |
| `public_profiles` view (PII-safe) | 007 | `lib/db.ts`, `lib/brand-db.ts`, `app/u/[id]` |
| triggers `clips_refuse_paid_post`, `clips_remember_paid_post` | 040 | every clip insert/approve (error text matches `POST_TAKEN_MESSAGE` handling in `lib/duplicate-post.ts`) |
| trigger `campaigns_keep_earned_views` | 044 | brand lowering `max_paid_views_per_clip` |
| trigger `campaigns_set_ended_at` | 032 | any path that stops/resumes a campaign |
| `handle_new_user` on `auth.users` | 001 | sign-up creates `profiles` |
| unique index on `clips.media_key` (live posts) | 031 | `isPostTaken` |
| `claim_reel` (service role only), tables `campaign_reels` / `reel_holds`, `campaigns.randomiser_enabled`, `clips.reel_id` | 050 | `lib/reel-actions.ts`, `uploadClips` (reads/deletes the hold, sets `reel_id`) |
| triggers `campaigns_randomiser_switch` (refuses turning on with zero reels: "Upload at least one reel…"; turning off deletes holds), `clips_lock_reel_id` (only server code sets `reel_id`) | 050 | `setRandomiser`, any campaign update |

Not called from TypeScript: `brand_campaign_spend` (004) and `brand_committed` (033).

Reel states (050): Held = row in `reel_holds` (one per clipper per campaign, one per reel). Used = DERIVED, a reel with a live clip (`tracking_status` in pending_review/tracking/flagged); not stored, so rejects, re-approvals and deletes from any path need no sync. `claim_reel` hands out a Free reel first, then (once all are used) a reel this clipper has no live clip from, least-posted first; `FOR UPDATE SKIP LOCKED` + `unique(reel_id)` keep two clickers off the same reel.

## Writing a new migration
1. Next number; header comment with purpose, why, run order vs deploy, and "Safe to re-run".
2. Idempotent DDL; wrap multi-statement data changes in a transaction.
3. New table: `enable row level security`, then the narrowest per-verb policies; if only the server writes it, no write policy and `revoke all … from anon, authenticated`.
4. New user-editable column on a locked table: decide whether it belongs in the lock trigger. New money/trust column: lock it (`auth.uid() is not null` → raise).
5. New function: `security definer` only when needed, always `set search_path`, explicit revoke/grant.
6. If TS mirrors a SQL rule (approved statuses, committed totals, payout methods), change both in the same PR (see `lib/CLAUDE.md` "Places that must change together").
7. Code that reads new columns should tolerate the migration not having run yet where practical (`select("*")` in `lib/campaign-overview.ts` because 036 may be missing; resource_links retry in `updateCampaignSettings`).

## What the PR must say
- Which migration(s) must run on prod, in what order, and **whether before or after the deploy** (before: code reads the new column/function; after: SQL would break old code, e.g. 030, 044b).
- Any manual follow-up (044b: refresh owed amounts on Admin > System; 032: set `ended_at` for listed campaigns by hand).
- A merged PR whose "run before" migration hasn't run breaks prod (missing column/function errors surface as 500s and `system` flow failures).
