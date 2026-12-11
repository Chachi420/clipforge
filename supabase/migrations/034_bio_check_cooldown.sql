-- 034: server-side cooldown for the automated bio check, and one verified
-- owner per social account.
--
-- Each Instagram check is a paid Apify run, and the 45 s wait between checks
-- used to live only in the browser. bio_checked_at records the last check;
-- the server claims it atomically before running one. Only the service role
-- may write it, so a clipper can't reset it through the API.
--
-- The unique index makes the database refuse a second verified owner of the
-- same handle (capitals ignored), even if two verifications race. If prod
-- already has such a pair, this migration stops and names them: resolve
-- those by hand (unverify one), then run it again.
--
-- The app keeps working if this hasn't run yet (the check then just has no
-- server-side cooldown). Safe to re-run.

begin;

alter table social_accounts add column if not exists bio_checked_at timestamptz;

create or replace function social_accounts_lock_verification()
returns trigger language plpgsql as $$
begin
  if auth.uid() is null then
    return new;  -- service role: verification bot, admin
  end if;
  if new.verified is distinct from old.verified
     or new.verified_at is distinct from old.verified_at
     or new.follower_count is distinct from old.follower_count
     or new.platform_user_id is distinct from old.platform_user_id
     or new.bio_checked_at is distinct from old.bio_checked_at then
    raise exception 'social account verification fields cannot be changed via the API';
  end if;
  if new.user_id is distinct from old.user_id then
    raise exception 'social_accounts.user_id cannot be changed';
  end if;
  -- A verified account keeps its identity: no renaming it into another handle.
  if old.verified and (new.handle is distinct from old.handle
                       or new.platform is distinct from old.platform) then
    raise exception 'a verified account cannot change platform or handle';
  end if;
  return new;
end $$;

-- Inserts are checked by the RLS insert policy; keep the column out of them too.
drop policy if exists "own social accounts insert" on social_accounts;
create policy "own social accounts insert" on social_accounts
  for insert with check (
    user_id = auth.uid()
    and verified = false
    and verified_at is null
    and follower_count = 0
    and platform_user_id is null
    and bio_checked_at is null
  );

do $$
declare dupes text;
begin
  select string_agg(platform || ' ' || h, ', ') into dupes from (
    select platform::text, lower(handle) h from social_accounts
    where verified group by 1, 2 having count(*) > 1
  ) d;
  if dupes is not null then
    raise exception 'social accounts verified by more than one user: %', dupes;
  end if;
end $$;

create unique index if not exists social_accounts_one_verified_owner
  on social_accounts (platform, lower(handle)) where verified;

commit;
