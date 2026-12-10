-- 033: write one payout-cycle close in a single transaction.
--
-- The close cron computes the amounts and calls this once per campaign. The
-- cycle row is locked and nothing happens unless it is still 'live', so a run
-- that dies part way leaves no trace, and a repeated or overlapping run cannot
-- create a second payout or add a carried balance twice. Returns true when it
-- closed the cycle.
--
-- Run it BEFORE deploying the code that calls it. Safe to re-run.

begin;

create or replace function apply_payout_close(
  p_cycle_id uuid,
  p_snapshot_at timestamptz,
  p_payouts jsonb,
  p_carry jsonb,
  p_clip_payouts jsonb,
  p_next_start date,   -- null: open no further cycle (ended campaign)
  p_next_end date
) returns boolean
language plpgsql
set search_path = public
as $$
declare
  cycle payout_cycles%rowtype;
begin
  select * into cycle from payout_cycles where id = p_cycle_id for update;
  if not found or cycle.status <> 'live' then
    return false;
  end if;

  -- A payout already on a live cycle means something is wrong: the unique
  -- (cycle_id, user_id) constraint fails the whole close rather than guess.
  insert into payouts
    (cycle_id, user_id, role, status, estimated_amount, total_views, total_clips, method, address)
  select cycle.id, p.user_id, 'clipper', 'pending',
         p.estimated_amount, p.total_views, p.total_clips, p.method, p.address
  from jsonb_to_recordset(p_payouts) as p(
    user_id uuid, estimated_amount numeric, total_views bigint,
    total_clips int, method payout_method, address text
  );

  insert into payout_carryover (user_id, campaign_id, amount, updated_at)
  select c.user_id, cycle.campaign_id, c.amount, now()
  from jsonb_to_recordset(p_carry) as c(user_id uuid, amount numeric)
  on conflict (user_id, campaign_id)
    do update set amount = excluded.amount, updated_at = excluded.updated_at;

  update clips set payout = c.payout
  from jsonb_to_recordset(p_clip_payouts) as c(id uuid, payout numeric)
  where clips.id = c.id and clips.campaign_id = cycle.campaign_id;

  update payout_cycles
  set status = 'awaiting_mark_paid', snapshot_at = p_snapshot_at
  where id = cycle.id;

  if p_next_start is not null then
    insert into payout_cycles (campaign_id, cycle_number, period_start, period_end, status)
    values (cycle.campaign_id, cycle.cycle_number + 1, p_next_start, p_next_end, 'live');
  end if;

  return true;
end;
$$;

-- Only the server (service role) may call it.
revoke all on function apply_payout_close(uuid, timestamptz, jsonb, jsonb, jsonb, date, date)
  from public, anon, authenticated;
grant execute on function apply_payout_close(uuid, timestamptz, jsonb, jsonb, jsonb, date, date)
  to service_role;

commit;
