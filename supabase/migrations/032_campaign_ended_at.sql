-- 032: record when a campaign ends.
--
-- The payout close pays an ended campaign (paused, or 'private' = "Ended" in
-- the brand UI) for views up to this instant. A trigger sets it, so every
-- path that stops a campaign is covered (days running out, budget cap, brand
-- suspension, admin or brand pause). Resuming clears it.
--
-- Campaigns already stopped when this runs keep no date, because it was never
-- recorded and guessing "now" would pay views gathered long after they
-- stopped. They are not closed until a date is set. The query at the end lists
-- the ones with clips to pay; set each with
--   update campaigns set ended_at = '2026-01-31 23:59+00' where id = '...';
-- (a bare date means midnight at its start and would drop that day).
--
-- Additive. Run it BEFORE deploying the code that reads ended_at.
-- Safe to re-run.

begin;

alter table campaigns add column if not exists ended_at timestamptz;

create or replace function campaigns_set_ended_at() returns trigger
language plpgsql as $$
begin
  if new.status = 'active' then
    new.ended_at := null;
  elsif old.status = 'active' and new.status in ('paused', 'private') then
    new.ended_at := now();
  elsif current_user in ('anon', 'authenticated') then
    -- The date decides payouts, so a brand's own session cannot move it. The
    -- server and the SQL editor can still correct it.
    new.ended_at := old.ended_at;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_campaigns_ended_at on campaigns;

create trigger trg_campaigns_ended_at
  before update on campaigns
  for each row execute function campaigns_set_ended_at();

commit;

-- Stopped campaigns with clips to pay and no end date.
select c.id, c.name, c.status, count(*) as tracking_clips
from campaigns c
join clips k on k.campaign_id = c.id and k.tracking_status = 'tracking'
where c.status in ('paused', 'private') and c.ended_at is null
group by c.id, c.name, c.status;
