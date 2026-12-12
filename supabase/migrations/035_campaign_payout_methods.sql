-- 035: a campaign can pay clippers by more than one method.
--
-- Adds campaigns.payout_methods (an array of the payout_method enum) and
-- fills it from the single payout_method column. The app keeps writing
-- payout_method as the first method, so anything still reading it is right.
--
-- Payout method is shown to clippers only; no payout math reads it, so a
-- brand may change it after approval (the rate stays locked by 021).
--
-- Additive. Run it BEFORE deploying the code that writes payout_methods.
-- Safe to re-run.

begin;

alter table campaigns add column if not exists payout_methods payout_method[];

update campaigns
set payout_methods = array[payout_method]
where payout_methods is null or cardinality(payout_methods) = 0;

-- No default and nullable on purpose: a row inserted with only payout_method
-- (seed.sql, older code) reads as [payout_method] via payoutMethodsOf(),
-- instead of a default that would disagree with it.
alter table campaigns drop constraint if exists campaigns_payout_methods_nonempty;
alter table campaigns add constraint campaigns_payout_methods_nonempty
  check (cardinality(payout_methods) > 0);

commit;
