-- 044: a cap on how many views one post is paid for.
--
-- campaigns.max_paid_views_per_clip: views past it earn nothing. Null = not set
-- (no cap), so old campaigns are unchanged until 044b runs. New rows get 2M.
-- clips.cap_kept_views: when a brand LOWERS the cap, a clip already above it
-- keeps the views it had at that moment (up to the old cap), so earned money
-- is never taken away. Written only by the trigger below.
--
-- The default is set in a second statement ON PURPOSE: adding the column with
-- a default would cap every existing campaign at once without the trigger
-- running, and nothing would be kept.
--
-- Run it BEFORE deploying the code that comes with it (balances and payout
-- requests read the new columns). Then deploy, then run 044b. Safe to re-run.

begin;
set local lock_timeout = '5s';

alter table campaigns add column if not exists max_paid_views_per_clip bigint;
alter table campaigns drop constraint if exists campaigns_max_paid_views_min;
alter table campaigns add constraint campaigns_max_paid_views_min
  check (max_paid_views_per_clip is null or max_paid_views_per_clip >= 1000);
alter table campaigns alter column max_paid_views_per_clip set default 2000000;

alter table clips add column if not exists cap_kept_views bigint;

create or replace function campaigns_keep_earned_views() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- Lock the clips in id order first, so this can't deadlock with a payout request.
  perform 1 from clips
  where campaign_id = new.id and tracking_status in ('tracking', 'flagged')
  order by id for update;
  -- Approved clips: tracking, and flagged (they can be restored later).
  update clips k set cap_kept_views = greatest(
    coalesce(k.cap_kept_views, 0),
    least(b.latest, coalesce(old.max_paid_views_per_clip, b.latest)))
  from clip_view_bounds(
    coalesce((select array_agg(id) from clips
              where campaign_id = new.id and tracking_status in ('tracking', 'flagged')), '{}'),
    null) b
  where k.id = b.clip_id and b.latest > new.max_paid_views_per_clip;
  return null;
end $$;

revoke all on function campaigns_keep_earned_views() from public, anon, authenticated;

drop trigger if exists trg_campaigns_keep_earned_views on campaigns;
create trigger trg_campaigns_keep_earned_views
  after update of max_paid_views_per_clip on campaigns
  for each row
  when (new.max_paid_views_per_clip is not null
    and new.max_paid_views_per_clip is distinct from old.max_paid_views_per_clip
    and (old.max_paid_views_per_clip is null
         or new.max_paid_views_per_clip < old.max_paid_views_per_clip))
  execute function campaigns_keep_earned_views();


-- request_payout from 033 with one change: it locks the campaigns first (see the comment inside).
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
  -- Campaigns before clips, in id order: a brand lowering its cap (trigger on
  -- campaigns, 044) locks the campaign and then its clips, so a request that
  -- took clips first could deadlock with it.
  perform 1 from campaigns
  where id in (select "campaignId" from jsonb_to_recordset(p_lines) as l("campaignId" uuid))
  order by id for update;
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

commit;
