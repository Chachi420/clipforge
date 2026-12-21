-- 046: admin-only preview of the budget bar scaled by 1:N.
--
-- campaigns.budget_display_ratio: null = off, otherwise a whole number 2..1000.
-- Display only, and only ever shown to admin accounts (lib/budget-display.ts):
-- no payout, limit, balance or admin figure reads it. Admins set it from the
-- admin campaign page; brands cannot write it, even straight through the API.
--
-- Run it BEFORE deploying the code. Safe to re-run.

alter table campaigns add column if not exists budget_display_ratio numeric;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'campaigns_budget_display_ratio_range') then
    alter table campaigns
      add constraint campaigns_budget_display_ratio_range
      check (budget_display_ratio is null
             or (budget_display_ratio between 2 and 1000 and budget_display_ratio = floor(budget_display_ratio)));
  end if;
end $$;

-- A signed-in user's own session (auth.uid() is set) may not change it; the
-- server (service role, no JWT) may, the same pattern as 021.
create or replace function campaigns_lock_budget_ratio() returns trigger
language plpgsql as $$
begin
  if auth.uid() is not null
     and new.budget_display_ratio is distinct from (case when tg_op = 'UPDATE' then old.budget_display_ratio else null end) then
    raise exception 'budget_display_ratio is set by admins only';
  end if;
  return new;
end $$;

drop trigger if exists trg_campaigns_lock_budget_ratio on campaigns;
create trigger trg_campaigns_lock_budget_ratio
  before insert or update on campaigns
  for each row execute function campaigns_lock_budget_ratio();
