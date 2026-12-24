-- 049: a follower tier's multiplier must be a finite number above 0 (#152).
--
-- Brands can write campaign_rate_tiers directly (015's policy), and owed
-- amounts multiply by it, so a 0, negative or NaN multiplier would make
-- earnings zero, negative or broken. There is no upper limit, and tiers stay
-- editable by brands and admins after a campaign is live (owner decisions,
-- 25 Dec 2026). cleanRateTiers (lib/rate-tiers.ts) applies the same rule.
-- `< 'Infinity'` also rules out NaN: Postgres sorts NaN above Infinity,
-- and 'NaN' > 0 is true.
--
-- RUN ORDER: any time; the app already sends only valid tiers.
-- If existing rows break it, the VALIDATE step stops and rolls back: list them with
--   select * from campaign_rate_tiers
--   where not (multiplier > 0 and multiplier < 'Infinity' and min_followers >= 0);
-- (0 tier rows on the 25 Dec 2026 prod clone). Safe to re-run.
--
-- ROLLBACK: alter table campaign_rate_tiers drop constraint if exists campaign_rate_tiers_sane;

begin;
set local lock_timeout = '5s';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'campaign_rate_tiers_sane') then
    alter table campaign_rate_tiers add constraint campaign_rate_tiers_sane
      check (multiplier > 0 and multiplier < 'Infinity' and min_followers >= 0) not valid;
  end if;
end $$;
alter table campaign_rate_tiers validate constraint campaign_rate_tiers_sane;

commit;
