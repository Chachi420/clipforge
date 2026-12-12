-- 036_campaign_visibility_min_followers.sql
-- Optional follower rule for who can see a campaign in the dashboard.
-- NULL = off (everyone sees it). Otherwise only clippers whose best verified
-- account has at least this many followers see or join it
-- (lib/campaign-visibility.ts). Public pages still list every campaign.
-- Safe to run twice.

alter table campaigns add column if not exists visibility_min_followers int;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'campaigns_visibility_min_followers_positive'
  ) then
    alter table campaigns
      add constraint campaigns_visibility_min_followers_positive
      check (visibility_min_followers is null or visibility_min_followers > 0);
  end if;
end $$;
