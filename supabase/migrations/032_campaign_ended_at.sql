-- 032: record when a campaign ends.
--
-- The payout close pays an ended campaign (paused, or 'private' = "Ended" in
-- the brand UI) for views up to this instant. A trigger sets it, so every
-- path that stops a campaign is covered (days running out, budget cap, brand
-- suspension, admin or brand pause). Resuming clears it.
--
-- Campaigns already stopped when this runs get the current time: their real
-- end date was never recorded.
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
  else
    -- Only the transitions above change it: the date decides payouts, so
    -- an ordinary update of the campaign row cannot move it.
    new.ended_at := old.ended_at;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_campaigns_ended_at on campaigns;

update campaigns set ended_at = now()
where status in ('paused', 'private') and ended_at is null;

create trigger trg_campaigns_ended_at
  before update on campaigns
  for each row execute function campaigns_set_ended_at();

commit;
