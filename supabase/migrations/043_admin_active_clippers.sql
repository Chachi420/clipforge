-- 043: active clippers count for the admin overview.
--
-- An active clipper has more than 0 tracking clips on a live campaign
-- (campaigns.status = 'active'). Flagged clips don't count, the same as
-- tracked_clippers in admin_campaign_stats (042). The campaign must be live
-- because clips stay 'tracking' after a campaign is paused or ends (032).
--
-- SQL, not a select in the app: the API cannot count distinct values and a
-- plain read stops at 1,000 rows (see 038).
--
-- Run it BEFORE deploying the code that calls it. Safe to re-run.

create or replace function admin_active_clippers()
returns bigint
language sql stable set search_path = public as $$
  select count(distinct k.user_id)
  from clips k
  join campaigns c on c.id = k.campaign_id
  where k.tracking_status = 'tracking'
    and c.status = 'active'
$$;

-- Server only (the admin panel uses the service role).
revoke all on function admin_active_clippers() from public, anon, authenticated;
grant execute on function admin_active_clippers() to service_role;
