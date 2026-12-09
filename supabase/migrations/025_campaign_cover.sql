-- 025: cover image link for campaign cards and the campaign overlay.
--
-- Brands paste an https link in the create / settings forms (same pattern as
-- brands.logo_url). Cards fall back to the brand mark when it's empty.
--
-- RUN THIS IN THE SQL EDITOR BEFORE DEPLOYING the code that writes it.
-- The app only sends cover_url when a brand fills it in, but the edit form
-- would fail for anyone who does until this column exists.
--
-- Additive column + idempotent backfill. Safe to re-run.

alter table campaigns add column if not exists cover_url text;

-- One-off backfill (idempotent): campaigns the payout-close cron paused for
-- hitting their budget cap before it also zeroed days_left. Same rule as the
-- cron: lifetime sum of payouts.estimated_amount >= budget_cap. Afterwards
-- they read as ended ("Closed") on clipper cards, like time-expired ones.
update campaigns c
set days_left = 0
where c.status = 'paused'
  and c.days_left > 0
  and c.budget_cap is not null
  and c.budget_cap > 0
  and (
    select coalesce(sum(p.estimated_amount), 0)
    from payouts p
    join payout_cycles pc on pc.id = p.cycle_id
    where pc.campaign_id = c.id
  ) >= c.budget_cap;
