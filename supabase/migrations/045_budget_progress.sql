-- 045: optional budget progress bar on campaigns.
--
-- campaigns.show_budget_progress: the brand's switch, off by default. Display
-- only: no payout, limit or balance reads it.
--
-- campaigns_earned: what each campaign's clippers have earned, for a whole
-- list in one call. Same total as the budget check (campaign_committed, 033).
--
-- Run it BEFORE deploying the code. Safe to re-run.

alter table campaigns add column if not exists show_budget_progress boolean not null default false;

create or replace function campaigns_earned(p_campaigns uuid[])
returns table (campaign_id uuid, earned numeric)
language sql stable set search_path = public as $$
  select c.id, campaign_committed(c.id) from campaigns c where c.id = any(p_campaigns)
$$;

-- Server only (the app reads it with the service role).
revoke all on function campaigns_earned(uuid[]) from public, anon, authenticated;
grant execute on function campaigns_earned(uuid[]) to service_role;
