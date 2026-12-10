-- 033: clippers request a payout; each view is paid once.
--
-- clips.paid_views is how far a clip has been paid. request_payout() records a
-- request in one transaction: it moves paid_views forward, creates the pending
-- payout rows (one payout_cycles row per campaign per request, so the admin
-- list and dashboards keep reading payouts as they did) and notes in
-- payout_items which clip each amount came from, so that
-- reject_payout_request() can undo exactly that.
--
-- campaign_unpaid holds what a campaign owes that nobody has asked for yet
-- (recomputed daily). campaign_committed() and brand_committed() add it to the
-- payouts already recorded; budget caps and brand balances use those.
--
-- Run it BEFORE deploying the code that calls it. Safe to re-run.

begin;

-- Clips already counted by an earlier monthly close start from what it saw.
-- Only when the column is first added: payout requests also write cycles with
-- a snapshot time, and re-running this later must not mark views as paid.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'clips' and column_name = 'paid_views'
  ) then
    alter table clips add column paid_views bigint;
    update clips c set paid_views = s.views
    from (
      select distinct on (k.id) k.id, m.views
      from clips k
      join payout_cycles p on p.campaign_id = k.campaign_id and p.snapshot_at is not null
      join clip_metric_snapshots m
        on m.clip_id = k.id and m.scanned_at <= p.snapshot_at and m.views > 0
      where k.tracking_status in ('tracking', 'flagged')
      order by k.id, m.scanned_at desc
    ) s
    where c.id = s.id;
  end if;
end $$;

create table if not exists payout_items (
  payout_id uuid not null references payouts(id) on delete cascade,
  clip_id uuid not null references clips(id) on delete cascade,
  amount numeric not null,
  prev_paid_views bigint,           -- null: the clip had never been paid
  paid_views bigint not null,
  primary key (payout_id, clip_id)
);

create table if not exists campaign_unpaid (
  campaign_id uuid primary key references campaigns(id) on delete cascade,
  amount numeric not null default 0,
  updated_at timestamptz not null default now()
);

-- No policies: only the server (service role) reads or writes these.
alter table payout_items enable row level security;
alter table campaign_unpaid enable row level security;

create or replace function campaign_committed(p_campaign uuid) returns numeric
language sql stable set search_path = public as $$
  select coalesce((select sum(p.estimated_amount)
                   from payouts p join payout_cycles c on c.id = p.cycle_id
                   where c.campaign_id = p_campaign), 0)
       + coalesce((select amount from campaign_unpaid where campaign_id = p_campaign), 0)
$$;

create or replace function brand_committed(p_brand uuid) returns numeric
language sql stable set search_path = public as $$
  select coalesce(sum(campaign_committed(id)), 0) from campaigns where brand_id = p_brand
$$;

create or replace function request_payout(
  p_user uuid,
  p_lines jsonb,            -- [{campaignId, amount, views, clips}]
  p_clips jsonb,            -- [{id, campaignId, expected, paid_views, payout}]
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

    insert into payout_items (payout_id, clip_id, amount, prev_paid_views, paid_views)
    select new_payout, c.id, c.payout, c.expected, c.paid_views
    from jsonb_to_recordset(p_clips)
      as c(id uuid, "campaignId" uuid, expected bigint, paid_views bigint, payout numeric)
    where c."campaignId" = line."campaignId";

    -- It is a payout now, not unrequested money: don't count it twice.
    update campaign_unpaid set amount = greatest(amount - line.amount, 0), updated_at = now()
    where campaign_id = line."campaignId";

    return next new_payout;
  end loop;
end;
$$;

-- Cancels a clipper's waiting request. Their views become unpaid again, except
-- on clips flagged first: those stay counted as settled, so unflagging one
-- later cannot pay the views that were refused. Returns the payouts removed.
create or replace function reject_payout_request(p_user uuid) returns int
language plpgsql
set search_path = public
as $$
declare
  cycles uuid[];
  removed int;
begin
  perform 1 from profiles where id = p_user for update;
  -- Lock the waiting rows too: marking one paid does not touch the profile,
  -- and a payout must never be both paid and handed back.
  perform 1 from payouts where user_id = p_user and status = 'pending' for update;

  -- Handed-back money is owed again (views on flagged clips are not).
  insert into campaign_unpaid as u (campaign_id, amount)
  select c.campaign_id, sum(i.amount)
  from payout_items i
  join payouts p on p.id = i.payout_id
  join payout_cycles c on c.id = p.cycle_id
  join clips k on k.id = i.clip_id
  where p.user_id = p_user and p.status = 'pending' and k.tracking_status <> 'flagged'
  group by c.campaign_id
  on conflict (campaign_id)
    do update set amount = u.amount + excluded.amount, updated_at = now();

  update clips k set
    payout = greatest(coalesce(k.payout, 0) - i.amount, 0),
    paid_views = case when k.tracking_status = 'flagged' then k.paid_views else i.prev_paid_views end
  from payout_items i join payouts p on p.id = i.payout_id
  where p.user_id = p_user and p.status = 'pending' and k.id = i.clip_id;

  select array_agg(cycle_id) into cycles from payouts where user_id = p_user and status = 'pending';
  delete from payouts where user_id = p_user and status = 'pending';
  get diagnostics removed = row_count;
  delete from payout_cycles c
  where c.id = any(cycles) and not exists (select 1 from payouts p where p.cycle_id = c.id);
  return removed;
end;
$$;

revoke all on function request_payout(uuid, jsonb, jsonb, payout_method, text),
  reject_payout_request(uuid), campaign_committed(uuid), brand_committed(uuid)
  from public, anon, authenticated;
grant execute on function request_payout(uuid, jsonb, jsonb, payout_method, text),
  reject_payout_request(uuid), campaign_committed(uuid), brand_committed(uuid)
  to service_role;

commit;

-- Balances held by earlier monthly closes are not part of a request. This
-- should return no rows; pay any it lists by hand.
select * from payout_carryover where amount > 0;
