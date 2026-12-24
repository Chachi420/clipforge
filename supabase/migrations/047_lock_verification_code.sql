-- 047: only Wondeed issues a social account's verification code (#151).
--
-- The bio check proves ownership by finding the account's code in its bio,
-- so the code and its request time must only ever come from us. Now:
--   * on a user insert the database picks the code and the request time,
--     whatever the client sent;
--   * users can't change either column afterwards (the 034 lock, extended);
--   * every code must look like one we issue: "CF-" + 6 letters/digits;
--   * a pending (unverified) account whose code isn't in our exact issued
--     alphabet gets a fresh one. Honest app-made codes always match, so no
--     real clipper is affected; it only clears codes we didn't make.
-- The service role (verification bot, admin, scripts) is unaffected, apart
-- from the format check.
--
-- RUN ORDER: deploy the app code first (it reads the stored code back after
-- inserting), then run this. Running it before that deploy is safe for the
-- data, but a clipper adding an account in between would be shown the
-- app's own code instead of the stored one until they add it again.
--
-- If existing rows break the format, the VALIDATE step stops and the
-- migration rolls back: list them with
--   select id, platform, handle, verified, verification_code from social_accounts
--   where verification_code !~ '^CF-?[A-Z0-9]{6}$';
-- (none on the 25 Dec 2026 prod clone). Safe to re-run.
--
-- BEFORE RUNNING ON PROD:
--   select extnamespace::regnamespace from pg_extension where extname = 'pgcrypto';
--   select has_function_privilege('authenticated', 'gen_random_bytes(int)', 'execute');  -- t
-- AFTER: add one account on the site as a normal clipper; the code shown must
-- match the stored one, and a second "add" of the same handle must show it again.
--
-- ROLLBACK (nothing is destructive; only the lock is lost):
--   drop trigger if exists trg_social_accounts_issue_code on social_accounts;
--   drop function if exists social_accounts_issue_code(), social_accounts_new_code();
--   alter table social_accounts drop constraint if exists social_accounts_code_format;
--   then re-run 034's `create or replace function social_accounts_lock_verification`.

begin;
set local lock_timeout = '5s';

-- Same alphabet as makeVerificationCode in lib/actions.ts (no 0/O/1/I/L).
create or replace function social_accounts_new_code()
returns text language plpgsql volatile set search_path = public, extensions as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  -- Unqualified: pgcrypto may live in public or extensions (search_path covers both).
  bytes bytea := gen_random_bytes(6);
  code text := 'CF-';
begin
  for i in 0..5 loop
    code := code || substr(alphabet, 1 + get_byte(bytes, i) % length(alphabet), 1);
  end loop;
  return code;
end $$;

create or replace function social_accounts_issue_code()
returns trigger language plpgsql set search_path = public, extensions as $$
begin
  if auth.uid() is null then
    return new;  -- service role: keeps what it sent (still format-checked)
  end if;
  new.verification_code := social_accounts_new_code();
  new.verification_requested_at := now();
  return new;
end $$;

drop trigger if exists trg_social_accounts_issue_code on social_accounts;
create trigger trg_social_accounts_issue_code
  before insert on social_accounts
  for each row execute function social_accounts_issue_code();

-- 034's lock, plus the code and its request time.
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
     or new.bio_checked_at is distinct from old.bio_checked_at
     or new.verification_code is distinct from old.verification_code
     or new.verification_requested_at is distinct from old.verification_requested_at then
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

-- Pending accounts carrying a code outside our issued alphabet get a fresh
-- one (runs as the migration owner, so the lock trigger lets it through).
update social_accounts
   set verification_code = social_accounts_new_code(),
       verification_requested_at = now()
 where not verified
   and verification_code !~ '^CF-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'social_accounts_code_format') then
    alter table social_accounts add constraint social_accounts_code_format
      check (verification_code ~ '^CF-?[A-Z0-9]{6}$') not valid;
  end if;
end $$;
alter table social_accounts validate constraint social_accounts_code_format;

-- The insert trigger runs as the signed-in user, so `authenticated` keeps
-- EXECUTE on the generator; anonymous callers don't need it.
revoke all on function social_accounts_new_code() from public, anon;
grant execute on function social_accounts_new_code() to authenticated, service_role;

commit;
