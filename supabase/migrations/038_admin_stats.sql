-- 038: batched read helpers for the admin panel.
--
-- Why: the admin lists read clip counts and latest views with plain selects.
-- A single read returns at most 1,000 rows, so once there were more than 1,000
-- clips or snapshots the counts and "views" columns were silently wrong, and
-- brand balances cost one query per brand plus one per campaign.
--
-- admin_campaign_stats: per campaign, in one call:
--   clip_count        every clip submitted, any status
--   clippers          distinct people who submitted at least one clip
--   tracked_clippers  of those, people with at least one approved (tracking) clip
--   tracked_views     latest reading of each tracking clip, added up
--   committed         what the campaign owes clippers: recorded payouts plus
--                     unrequested earnings (campaign_committed, 033; the
--                     unrequested part is refreshed by the daily scan)
-- A reading of 0 is a failed fetch, never a real count, so it is skipped,
-- the same rule lib/payout-views.ts uses to price payouts.
--
-- clip_latest_views: the same latest reading for a list of clips.
--
-- Run it BEFORE deploying the code that calls it. Safe to re-run.

create or replace function admin_campaign_stats(p_campaign_ids uuid[])
returns table (
  campaign_id uuid,
  clip_count bigint,
  clippers bigint,
  tracked_clippers bigint,
  tracked_views bigint,
  committed numeric
)
language sql stable set search_path = public as $$
  select c.id,
         count(k.id),
         count(distinct k.user_id),
         count(distinct k.user_id) filter (where k.tracking_status = 'tracking'),
         coalesce(sum(s.views) filter (where k.tracking_status = 'tracking'), 0)::bigint,
         campaign_committed(c.id)
  from campaigns c
  left join clips k on k.campaign_id = c.id
  left join lateral (
    select m.views from clip_metric_snapshots m
    where m.clip_id = k.id and m.views > 0
    order by m.scanned_at desc limit 1
  ) s on true
  where c.id = any(p_campaign_ids)
  group by c.id
$$;

create or replace function clip_latest_views(p_clip_ids uuid[])
returns table (clip_id uuid, views bigint)
language sql stable set search_path = public as $$
  select k.id, coalesce(s.views, 0)::bigint
  from clips k
  left join lateral (
    select m.views from clip_metric_snapshots m
    where m.clip_id = k.id and m.views > 0
    order by m.scanned_at desc limit 1
  ) s on true
  where k.id = any(p_clip_ids)
$$;

-- Server only (the admin panel uses the service role).
revoke all on function admin_campaign_stats(uuid[]), clip_latest_views(uuid[])
  from public, anon, authenticated;
grant execute on function admin_campaign_stats(uuid[]), clip_latest_views(uuid[])
  to service_role;
