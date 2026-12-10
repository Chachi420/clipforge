-- 031: one live clip per post.
--
-- clips.media_key is "<platform>:<post id>" (lib/media-key.ts), set by the
-- upload action. The unique index lets a post be on one campaign only; a
-- rejected clip (not_tracking) gives the post up so it can be sent again.
--
-- Existing clips are filled in from the ordinary link forms. Where two live
-- clips already point at one post, only the oldest gets the key, so this never
-- fails; the query at the end lists the rest for a look.
--
-- Additive. Run it BEFORE deploying the code that writes media_key.
-- Safe to re-run.

begin;

alter table clips add column if not exists media_key text;

with parsed as (
  select id, submitted_at,
    case
      when platform = 'youtube' then 'youtube:' || coalesce(
        substring(post_url from 'youtu\.be/([A-Za-z0-9_-]{11})'),
        substring(post_url from '/(?:shorts|embed|live)/([A-Za-z0-9_-]{11})'),
        substring(post_url from '[?&]v=([A-Za-z0-9_-]{11})'))
      when platform = 'instagram' then
        'instagram:' || substring(post_url from '/(?:reel|reels|p|tv)/([A-Za-z0-9_-]+)')
    end as key
  from clips
  where tracking_status <> 'not_tracking' and media_key is null
),
first_per_post as (
  select distinct on (key) id, key from parsed
  where key is not null
  order by key, submitted_at, id
)
update clips c set media_key = f.key
from first_per_post f
where c.id = f.id
  and not exists (
    select 1 from clips x where x.media_key = f.key and x.tracking_status <> 'not_tracking'
  );

create unique index if not exists clips_one_per_post
  on clips (media_key) where tracking_status <> 'not_tracking';

commit;

-- Live clips with no key: a second copy of a post, or a link form not parsed.
select id, user_id, campaign_id, tracking_status, post_url
from clips
where media_key is null and tracking_status <> 'not_tracking'
order by submitted_at;
