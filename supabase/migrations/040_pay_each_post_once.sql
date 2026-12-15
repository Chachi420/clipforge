-- 040: each post is paid on one clip only, for good.
--
-- clips_one_per_post (031) stops two live clips sharing a post. This adds that
-- a post which has been paid stays taken, whatever later happens to its clip:
--  * paid_posts remembers it when the clip row goes (also by cascade);
--  * a new clip, or an approval, for a paid post is refused with the same error
--    as clips_one_per_post, which the app already explains;
--  * a clipper can't delete a clip that has been paid or is in a payout.
--
-- "Paid" is clips.paid_views (033): set when a payout is requested, handed back
-- if the request is rejected.
--
-- Run it BEFORE deploying the code that comes with it. Safe to re-run.

begin;
-- Fail and leave everything as it was, rather than queue behind a long query.
set local lock_timeout = '5s';

-- No user or clip id on purpose: it outlives both.
create table if not exists paid_posts (
  media_key text primary key,
  recorded_at timestamptz not null default now()
);
-- No policies: only the triggers below and the service role use it.
alter table paid_posts enable row level security;
revoke all on paid_posts from anon, authenticated;

-- Paid clips from before media_key was stored: remember their posts now, with
-- the same keys as lib/media-key.ts.
insert into paid_posts (media_key)
select distinct key from (
  select case platform
    when 'youtube' then 'youtube:' || coalesce(
      substring(split_part(post_url, '?', 1) from 'youtu\.be/([A-Za-z0-9_-]{11})'),
      substring(split_part(post_url, '?', 1) from '/(?:shorts|embed|live)/([A-Za-z0-9_-]{11})'),
      substring(post_url from '[?&]v=([A-Za-z0-9_-]{11})'))
    when 'instagram' then case when post_url !~ '/share/' then
      'instagram:' || substring(split_part(post_url, '?', 1) from '/(?:reel|reels|p|tv)/([A-Za-z0-9_-]+)') end
    when 'tiktok' then 'tiktok:' || substring(split_part(post_url, '?', 1) from '/(?:video|photo)/([0-9]+)')
  end as key
  from clips where paid_views > 0 and media_key is null
) k
where key is not null
on conflict do nothing;

create or replace function clips_remember_paid_post() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into paid_posts (media_key) values (old.media_key) on conflict do nothing;
  return null;
end $$;

create or replace function clips_refuse_paid_post() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from paid_posts where media_key = new.media_key)
     or exists (select 1 from clips x where x.media_key = new.media_key and x.id <> new.id and x.paid_views > 0)
  then
    raise exception 'clips_one_per_post: this post has already been paid' using errcode = 'unique_violation';
  end if;
  return new;
end $$;

revoke all on function clips_remember_paid_post(), clips_refuse_paid_post() from public, anon, authenticated;

drop trigger if exists trg_clips_remember_paid_post on clips;
create trigger trg_clips_remember_paid_post
  after delete on clips for each row
  when (old.paid_views > 0 and old.media_key is not null)
  execute function clips_remember_paid_post();

drop trigger if exists trg_clips_refuse_paid_post_insert on clips;
create trigger trg_clips_refuse_paid_post_insert
  before insert on clips for each row
  when (new.media_key is not null)
  execute function clips_refuse_paid_post();

drop trigger if exists trg_clips_refuse_paid_post_approve on clips;
create trigger trg_clips_refuse_paid_post_approve
  before update of tracking_status on clips for each row
  -- A clip that was itself paid may come back: its paid views stay counted.
  when (new.media_key is not null and coalesce(new.paid_views, 0) = 0
        and new.tracking_status = 'tracking' and old.tracking_status <> 'tracking')
  execute function clips_refuse_paid_post();

-- The trigger looks up every clip of a post, including ones not approved.
create index if not exists idx_clips_paid_media_key on clips (media_key) where paid_views > 0;

drop policy if exists "own clips delete" on clips;
create policy "own clips delete" on clips for delete
  using (
    user_id = auth.uid()
    and tracking_status in ('pending_review', 'not_tracking')
    and coalesce(paid_views, 0) = 0
    and coalesce(payout, 0) = 0
  );

commit;

-- Posts paid on more than one clip already. Should return no rows.
select media_key, count(*) from clips where paid_views > 0 and media_key is not null group by 1 having count(*) > 1;
-- Paid clips whose link isn't a single post, so they couldn't be recorded. Check by hand.
select id, post_url from clips
where paid_views > 0 and media_key is null
  and post_url !~ '/(reel|reels|p|tv|shorts|embed|live|video|photo)/|youtu\.be/|[?&]v=';
