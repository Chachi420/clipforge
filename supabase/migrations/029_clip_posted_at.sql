-- 029: record when a clip's post was published.
--
-- Only posts published within 24 hours before the clipper submitted them
-- count (lib/clip-freshness.ts). posted_at is the platform's publish time,
-- read server-side at upload. NULL means "not known yet": clips from before
-- this migration, and uploads where the platform could not be read. The scan
-- cron fills it in.
--
-- freshness_enforced marks clips submitted while the rule applied. Every row
-- that exists when this runs gets false (the rule never applied to them, so
-- the scan records their posted_at but never flags them); rows inserted after
-- get true. Re-running is safe: existing rows keep their value.
--
-- posted_at, submitted_at and freshness_enforced are server-set. The upload
-- action writes them with the service role, so the user insert policy below
-- rejects any row from a user session that supplies them. (Migration 030,
-- run after the deploy, removes the user insert path altogether.)
--
-- Additive, plus a policy that is strictly tighter for user sessions. Run it
-- BEFORE deploying the code that writes these columns.

begin;

alter table clips add column if not exists posted_at timestamptz;

alter table clips add column if not exists freshness_enforced boolean not null default false;
alter table clips alter column freshness_enforced set default true;

drop policy if exists "own clips insert" on clips;
create policy "own clips insert" on clips
  for insert with check (
    user_id = auth.uid()
    and tracking_status = 'pending_review'
    and coalesce(payout, 0) = 0
    and reviewed_by is null
    and reviewed_at is null
    and review_note is null
    and posted_at is null
    and freshness_enforced
    and submitted_at between now() - interval '2 minutes' and now() + interval '2 minutes'
    and post_url ~* '^https?://'
    and campaign_id in (select campaign_id from campaign_members where user_id = auth.uid())
    and campaign_id in (select id from campaigns where status = 'active')
    and (bounty_id is null
         or bounty_id in (select b.id from bounties b where b.campaign_id = clips.campaign_id))
  );

commit;
