-- 033: clippers request a payout; each view is paid once.
--
-- clips.paid_views is how far a clip has been paid. request_payout() records a
-- request in one transaction: it moves paid_views forward and creates the
-- pending payout rows an admin then pays. It writes one payout_cycles row per
-- campaign per request, so balances, budget caps and the admin payout list
-- keep reading payouts as they did.
--
-- Run it BEFORE deploying the code that calls it. Safe to re-run.

begin;

alter table clips add column if not exists paid_views bigint;

-- Clips already counted by an earlier monthly close start from what it saw.
update clips c set paid_views = s.views
from (
  select distinct on (k.id) k.id, m.views
  from clips k
  join payout_cycles p on p.campaign_id = k.campaign_id and p.snapshot_at is not null
  join clip_metric_snapshots m on m.clip_id = k.id and m.scanned_at <= p.snapshot_at and m.views > 0
  where k.tracking_status in ('tracking', 'flagged')
  order by k.id, m.scanned_at desc
) s
where c.id = s.id and c.paid_views is null;

create or replace function request_payout(
  p_user uuid,
  p_lines jsonb,            -- [{campaignId, amount, views, clips}]
  p_clips jsonb,            -- [{id, expected, paid_views, payout}]
  p_method payout_method,
  p_address text
) returns setof uuid
language plpgsql
set search_path = public
as $$
declare
  changed int;
  line record;
  new_cycle uuid;
  new_payout uuid;
begin
  -- One request at a time per clipper.
  perform 1 from profiles where id = p_user for update;
  if exists (select 1 from payouts where user_id = p_user and status = 'pending') then
    raise exception 'payout_already_pending';
  end if;

  -- Only if nothing moved since the amounts were worked out.
  update clips k set paid_views = c.paid_views, payout = coalesce(k.payout, 0) + c.payout
  from jsonb_to_recordset(p_clips) as c(id uuid, expected bigint, paid_views bigint, payout numeric)
  where k.id = c.id and k.user_id = p_user and k.tracking_status = 'tracking'
    and k.paid_views is not distinct from c.expected;
  get diagnostics changed = row_count;
  if changed <> jsonb_array_length(p_clips) then
    raise exception 'payout_clips_changed';
  end if;

  for line in
    select * from jsonb_to_recordset(p_lines)
      as l("campaignId" uuid, amount numeric, views bigint, clips int)
    order by "campaignId"
  loop
    perform 1 from campaigns where id = line."campaignId" for update;
    insert into payout_cycles
      (campaign_id, cycle_number, period_start, period_end, snapshot_at, status)
    select line."campaignId", coalesce(max(cycle_number), 0) + 1,
           current_date, current_date, now(), 'awaiting_mark_paid'
    from payout_cycles where campaign_id = line."campaignId"
    returning id into new_cycle;

    insert into payouts
      (cycle_id, user_id, role, status, estimated_amount, total_views, total_clips, method, address)
    values
      (new_cycle, p_user, 'clipper', 'pending', line.amount, line.views, line.clips, p_method, p_address)
    returning id into new_payout;
    return next new_payout;
  end loop;
end;
$$;

-- Only the server (service role) may call it.
revoke all on function request_payout(uuid, jsonb, jsonb, payout_method, text)
  from public, anon, authenticated;
grant execute on function request_payout(uuid, jsonb, jsonb, payout_method, text) to service_role;

commit;

-- Balances held by earlier monthly closes are not part of a request. This
-- should return no rows; pay any it lists by hand.
select * from payout_carryover where amount > 0;
