-- Run in the OLD BOT's Supabase SQL editor (huieqrrhyypqjorxfble), never the
-- website's. Both queries only read. Run them one at a time.

-- 1. Summary: counts and one total, no personal data.
select
  (select count(*) from social_accounts) as accounts,
  (select count(distinct discord_id) from social_accounts) as people,
  (select count(*) from clippers where upi is not null) as saved_upi,
  (select count(*) from campaigns) as campaigns,
  (select count(*) from clips) as clips,
  (select count(*) from payouts where status = 'paid') as paid_payouts,
  (select coalesce(round(sum(greatest(k.views - k.paid_views, 0) / 1000.0 * c.rate_per_1k), 2), 0)
     from clips k join campaigns c on c.id = k.campaign_id
    where k.status = 'approved') as unpaid_rupees;

-- 2. Everything, as one JSON value. It holds UPI IDs: save it to a file
--    outside the code folder and don't paste it into a chat.
select jsonb_build_object(
  'exported_at', now(),
  'clippers', (select coalesce(jsonb_agg(t order by t.discord_id), '[]') from clippers t),
  'campaigns', (select coalesce(jsonb_agg(t order by t.id), '[]') from campaigns t),
  'social_accounts', (select coalesce(jsonb_agg(t order by t.id), '[]') from social_accounts t),
  'clips', (select coalesce(jsonb_agg(t order by t.id), '[]') from clips t),
  'payouts', (select coalesce(jsonb_agg(t order by t.id), '[]') from payouts t)
) as export;
