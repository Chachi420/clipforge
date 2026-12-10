-- 031: one live clip per post.
--
-- clips.media_key is "<platform>:<post id>" (lib/media-key.ts), set by the
-- upload action; media_verified says the upload proved the clipper is the
-- author. A post is taken by a clip that is being tracked (or flagged), or by
-- one in review whose author is proven. A clip in review without that proof
-- takes nothing, so it cannot block the real author; approving it fails if the
-- post is already taken. A rejected clip (not_tracking) takes nothing either.
--
-- Existing clips are filled in from the ordinary link forms. Where two tracked
-- clips already point at one post, only the first gets the key, so this never
-- fails; the query at the end lists everything worth a look.
--
-- Run it BEFORE deploying the code that writes these columns, and RUN IT AGAIN
-- right after the deploy: it fills in clips uploaded in between. Safe to re-run.

begin;

alter table clips add column if not exists media_key text;
alter table clips add column if not exists media_verified boolean not null default false;

with parsed as (
  select id, submitted_at, tracking_status,
    (tracking_status in ('tracking', 'flagged') or media_verified) as takes_post,
    case
      when platform = 'youtube' then 'youtube:' || coalesce(
        substring(split_part(post_url, '?', 1) from 'youtu\.be/([A-Za-z0-9_-]{11})'),
        substring(split_part(post_url, '?', 1) from '/(?:shorts|embed|live)/([A-Za-z0-9_-]{11})'),
        substring(post_url from '[?&]v=([A-Za-z0-9_-]{11})'))
      -- share links carry a token that is not the post's code
      when platform = 'instagram' and post_url !~ '/share/' then
        'instagram:' || substring(split_part(post_url, '?', 1) from '/(?:reel|reels|p|tv)/([A-Za-z0-9_-]+)')
    end as key
  from clips
  where tracking_status <> 'not_tracking' and media_key is null
),
ranked as (
  select id, key, takes_post,
    row_number() over (
      partition by key, takes_post
      order by (tracking_status = 'tracking') desc, submitted_at, id
    ) as n
  from parsed
  where key is not null
)
update clips c set media_key = r.key
from ranked r
where c.id = r.id
  and (not r.takes_post or (r.n = 1 and not exists (
    select 1 from clips x
    where x.media_key = r.key
      and (x.tracking_status in ('tracking', 'flagged')
           or (x.tracking_status = 'pending_review' and x.media_verified))
  )));

create unique index if not exists clips_one_per_post
  on clips (media_key)
  where tracking_status in ('tracking', 'flagged')
     or (tracking_status = 'pending_review' and media_verified);

commit;

-- Live clips with no key, or sharing a post with another live clip.
select id, user_id, campaign_id, tracking_status, post_url
from clips c
where tracking_status <> 'not_tracking'
  and (media_key is null or exists (
    select 1 from clips x
    where x.media_key = c.media_key and x.id <> c.id and x.tracking_status <> 'not_tracking'
  ))
order by media_key, submitted_at;
