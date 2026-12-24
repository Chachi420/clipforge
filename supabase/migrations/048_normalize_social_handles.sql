-- 048: the database stores every social handle in one form (#172).
--
-- cleanHandle (lib/handle.ts) turns what a clipper types into "@name",
-- lowercase, but the database never enforced that: rows saved before the
-- lowercase rule (19 of 51 on the 25 Dec 2026 prod clone) and any write that
-- skips cleanHandle can hold "@Name" or "name". The two unique rules,
-- unique(user_id, platform, handle) and social_accounts_one_verified_owner on
-- (platform, lower(handle)), then miss copies of the same account. Now:
--   * social_accounts_handle_form(text) is the one SQL definition of the form;
--   * existing handles are rewritten into it (after a duplicate check);
--   * a BEFORE INSERT/UPDATE trigger rewrites every new handle into it, for
--     every writer, so both unique rules compare like with like.
-- All lookups already match handles case-insensitively (ilikeExact), so the
-- app keeps finding every row.
--
-- RUN ORDER: any time; the app already writes the stored form.
-- If two rows would become the same account, the migration stops, rolls back
-- and names them: merge or delete one by hand, then run it again.
-- (none on the 25 Dec 2026 prod clone). Safe to re-run.
--
-- ROLLBACK (the rewritten handles stay lowercase, which the app expects):
--   drop trigger if exists trg_social_accounts_handle_form on social_accounts;
--   drop function if exists social_accounts_handle_form_trg(), social_accounts_handle_form(text);

begin;
set local lock_timeout = '5s';

-- Must give the same result as cleanHandle for anything cleanHandle accepts,
-- and must be idempotent: f(f(x)) = f(x).
create or replace function social_accounts_handle_form(h text)
returns text language sql immutable strict set search_path = public as $$
  -- All leading "@"s, not just one: cleanHandle never stores "@" inside a
  -- name, so "@@name" can only be a copy of "@name".
  select '@' || lower(ltrim(btrim(h), '@'));
$$;

-- Two rows that would collide once rewritten: stop and name them.
do $$
declare dupes text;
begin
  select string_agg(d, ', ') into dupes from (
    select platform::text || ' ' || social_accounts_handle_form(handle) || ' (same user)' d
      from social_accounts group by user_id, platform, social_accounts_handle_form(handle)
      having count(*) > 1
    union all
    select platform::text || ' ' || social_accounts_handle_form(handle) || ' (verified twice)'
      from social_accounts where verified
      group by platform, social_accounts_handle_form(handle) having count(*) > 1
  ) x;
  if dupes is not null then
    raise exception 'social accounts that become the same handle: %', dupes;
  end if;
end $$;

-- Runs as the migration owner, so the 021/034 lock on verified handles lets it through.
update social_accounts
   set handle = social_accounts_handle_form(handle)
 where handle is distinct from social_accounts_handle_form(handle);

create or replace function social_accounts_handle_form_trg()
returns trigger language plpgsql set search_path = public as $$
begin
  new.handle := social_accounts_handle_form(new.handle);
  return new;
end $$;

-- BEFORE triggers fire in name order: "handle_form" runs before
-- "lock_verification", so a case-only edit of a verified handle becomes a no-op.
drop trigger if exists trg_social_accounts_handle_form on social_accounts;
create trigger trg_social_accounts_handle_form
  before insert or update of handle on social_accounts
  for each row execute function social_accounts_handle_form_trg();

commit;
