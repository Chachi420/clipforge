-- 039: payout method rules in the database, and balances without the history.
--
-- 1. A new or edited payout address must be one that can work. Rows saved
--    before this stay as they are and can still be switched to or removed.
-- 2. The same payout method can't be saved twice. The index also serves the
--    "my payout methods" read on every dashboard page.
-- 3. set_default_payout_method(): switches in one statement, so there is never
--    a moment with two defaults or none.
-- 4. clip_view_bounds(): each clip's latest and earliest reading, which is all
--    a balance needs. It used to read every daily reading of every clip.
--
-- Run it BEFORE deploying the code that calls it: without it balances show
-- "—" and payouts can't be requested. Safe to re-run.

begin;

-- Keep the patterns the same as ADDRESS_RULES in lib/payout-methods.ts.
create or replace function check_payout_address() returns trigger
language plpgsql set search_path = public as $$
begin
  if length(new.identifier) > 254 or new.identifier !~ (case new.type::text
    when 'upi' then '^[A-Za-z0-9_.-]+@[A-Za-z][A-Za-z0-9]*$'
    when 'paypal' then '^[A-Za-z0-9_.%+''-]+@[A-Za-z0-9.-]+[.][A-Za-z]{2,}$'
    else '^0x[0-9a-fA-F]{40}$'
  end) then
    raise exception 'invalid_payout_address' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists payment_methods_address on payment_methods;
create trigger payment_methods_address
  before insert or update of type, identifier on payment_methods
  for each row execute function check_payout_address();

create unique index if not exists payment_methods_no_duplicates
  on payment_methods (user_id, type, lower(identifier));

-- Returns the method that gets the money now; no row when it isn't the
-- caller's. Runs as the caller, so row-level security applies too.
create or replace function set_default_payout_method(p_method uuid)
returns table (type payout_method, identifier text)
language sql set search_path = public as $$
  with switched as (
    update payment_methods m set is_default = (m.id = p_method)
    where m.user_id = auth.uid()
      and exists (select 1 from payment_methods o where o.id = p_method and o.user_id = auth.uid())
    returning m.id, m.type, m.identifier
  )
  select s.type, s.identifier from switched s where s.id = p_method
$$;

-- Readings of 0 are failed fetches, not views. On equal times the highest id
-- wins. p_as_of: ignore readings taken after it.
create or replace function clip_view_bounds(p_clips uuid[], p_as_of timestamptz default null)
returns table (clip_id uuid, latest bigint, earliest bigint)
language sql stable set search_path = public as $$
  select c.id, l.views, e.views
  from unnest(p_clips) as c(id)
  cross join lateral (
    select s.views from clip_metric_snapshots s
    where s.clip_id = c.id and s.views > 0 and s.scanned_at <= coalesce(p_as_of, 'infinity')
    order by s.scanned_at desc, s.id desc limit 1
  ) l
  cross join lateral (
    select s.views from clip_metric_snapshots s
    where s.clip_id = c.id and s.views > 0 and s.scanned_at <= coalesce(p_as_of, 'infinity')
    order by s.scanned_at, s.id desc limit 1
  ) e
$$;

revoke all on function set_default_payout_method(uuid), clip_view_bounds(uuid[], timestamptz), check_payout_address()
  from public, anon, authenticated;
grant execute on function set_default_payout_method(uuid) to authenticated, service_role;
grant execute on function clip_view_bounds(uuid[], timestamptz) to service_role;

commit;

-- Addresses saved before the rule that could not be paid as they are. Ask
-- these clippers to add the right one.
select user_id, type, created_at from payment_methods
where type = 'paypal' and identifier !~ '^[A-Za-z0-9_.%+''-]+@[A-Za-z0-9.-]+[.][A-Za-z]{2,}$';
