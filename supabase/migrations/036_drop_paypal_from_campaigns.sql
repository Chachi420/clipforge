-- 036: Wondeed no longer pays by PayPal.
--
-- Campaigns: PayPal comes out of payout_methods. A campaign that offered only
-- PayPal now offers every method Wondeed pays with (UPI, USDT, USDC on
-- Ethereum): the team sends payouts, so the brand loses nothing.
-- payout_method mirrors the first method, and new rows default to UPI.
--
-- Clippers' saved PayPal methods are NOT changed or deleted: the app labels
-- them "PayPal (no longer supported)" and no longer accepts new ones. The
-- queries at the end list who to contact before paying them.
--
-- Needs 035. The payout_method enum keeps 'paypal' (Postgres cannot drop an
-- enum value without rebuilding the type). Safe to re-run.

begin;

update campaigns
set payout_methods = coalesce(
      nullif(array_remove(payout_methods, 'paypal'), '{}'),
      array['upi', 'usdt_eth', 'usdc_eth']::payout_method[]
    )
where 'paypal' = any(payout_methods);

update campaigns
set payout_method = payout_methods[1]
where payout_method = 'paypal';

alter table campaigns alter column payout_method set default 'upi';

commit;

-- Clippers whose saved payout method is PayPal (default first).
select user_id, is_default, created_at
from payment_methods
where type = 'paypal'
order by is_default desc, created_at;

-- Open payout requests going to PayPal.
select id, user_id, estimated_amount
from payouts
where method = 'paypal' and status = 'pending';
