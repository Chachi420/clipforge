-- One-off data fix for campaigns created before the platform fix.
--
-- Until this fix the brand brief form started with TikTok selected but never
-- showed it, so every campaign made there asks for TikTok whether or not the
-- brand wanted it. Run BEFORE deploying the fix: after it, brands can pick
-- TikTok on purpose and this script can't tell the difference.
--
-- Step 1, preview (changes nothing):
select c.slug, c.name, c.status, c.platforms,
       (select count(*) from clips k where k.campaign_id = c.id and k.platform = 'tiktok') as tiktok_clips
from campaigns c
where 'tiktok' = any (c.platforms)
order by c.created_at;

-- Step 2, the fix. Keeps TikTok where a TikTok clip was already submitted
-- (clippers relied on it) and where TikTok is the only platform (removing it
-- would leave none). Safe to run twice.
-- update campaigns c
-- set platforms = array_remove(c.platforms, 'tiktok')
-- where 'tiktok' = any (c.platforms)
--   and cardinality(c.platforms) > 1
--   and not exists (select 1 from clips k where k.campaign_id = c.id and k.platform = 'tiktok');
