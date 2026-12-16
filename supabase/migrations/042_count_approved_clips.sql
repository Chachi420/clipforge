-- 042: clip counts count approved clips only.
--
-- Why: the public campaign overlay (campaign_stats) and the admin campaign
-- pages (admin_campaign_stats.clip_count) counted every clip, rejected and
-- waiting ones included, and campaign_stats also added up their views.
-- Approved means tracking or flagged, the same as APPROVED_STATUSES in
-- lib/clip-status.ts.
--
-- create or replace keeps each function's grants. Safe to re-run.

create or replace function campaign_stats(c_id uuid)
returns table (clip_count bigint, total_views bigint) language sql stable as $$
  select count(distinct c.id),
         coalesce(sum(s.views),0)
  from clips c
  left join lateral (
    select views from clip_metric_snapshots
    where clip_id = c.id order by scanned_at desc limit 1
  ) s on true
  where c.campaign_id = c_id
    and c.tracking_status in ('tracking', 'flagged');
$$;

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
         count(k.id) filter (where k.tracking_status in ('tracking', 'flagged')),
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
