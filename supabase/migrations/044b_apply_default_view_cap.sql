-- 044b: put the 2M cap on campaigns that existed before 044.
--
-- Run it AFTER the code that comes with 044 is deployed, never before: until
-- then old code pays uncapped and stores raw views. The trigger from 044 fires
-- for each campaign, so clips already past the cap keep what they have earned.
-- A campaign whose per-post minimum is above 2M gets that minimum instead.
-- Afterwards, open Admin > System and refresh the owed amounts (or wait for the
-- daily scan), and tell clippers about the cap.
--
-- Clips already above 2M keep everything counted so far (they are paid on those
-- views); only views gained after this point are capped. Safe to re-run.

begin;
set local lock_timeout = '5s';

update campaigns
set max_paid_views_per_clip = greatest(2000000, coalesce(min_views_per_post, 0))
where max_paid_views_per_clip is null;

commit;

-- Campaigns that got more than 2M because of their own minimum.
select id, name, min_views_per_post, max_paid_views_per_clip from campaigns where min_views_per_post > 2000000;
