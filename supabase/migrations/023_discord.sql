-- 023: Discord account link + "must be in the Wondeed server to post" gate.
--
-- profiles.discord_* is written only by trusted server code (OAuth callback,
-- Discord bot) with the service role. Users can never set these themselves,
-- otherwise anyone could claim someone else's Discord ID or flip the
-- "in server" flag to skip the posting gate.

alter table profiles add column if not exists discord_id text;
alter table profiles add column if not exists discord_username text;
alter table profiles add column if not exists discord_avatar_url text;
alter table profiles add column if not exists discord_in_guild boolean not null default false;
alter table profiles add column if not exists discord_linked_at timestamptz;

create unique index if not exists profiles_discord_id_key
  on profiles (discord_id) where discord_id is not null;

-- Replaces 021's version: same rules + discord_* columns locked.
create or replace function profiles_lock_role_status()
returns trigger as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.role is distinct from old.role and new.role = 'admin' then
    raise exception 'profiles.role cannot be changed to admin via the API';
  end if;
  if new.status is distinct from old.status then
    raise exception 'profiles.status cannot be changed via the API';
  end if;
  if new.email is distinct from old.email
     or new.provider is distinct from old.provider
     or new.provider_user_id is distinct from old.provider_user_id then
    raise exception 'profile identity fields cannot be changed via the API';
  end if;
  if new.discord_id is distinct from old.discord_id
     or new.discord_username is distinct from old.discord_username
     or new.discord_avatar_url is distinct from old.discord_avatar_url
     or new.discord_in_guild is distinct from old.discord_in_guild
     or new.discord_linked_at is distinct from old.discord_linked_at then
    raise exception 'Discord link fields are set by Wondeed only';
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

-- Posting gate, enforced in the database as well as in uploadClips: a
-- clipper's own insert (auth.uid() set — website or bot acting as them) is
-- refused unless they have linked Discord and are in the Wondeed server.
-- Service-role inserts (admin tools, imports) are not affected.
create or replace function clips_require_discord()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if not exists (
    select 1 from profiles
    where id = auth.uid() and discord_id is not null and discord_in_guild
  ) then
    raise exception 'Link your Discord and join the Wondeed server before posting clips.';
  end if;
  return new;
end $$;

drop trigger if exists trg_clips_require_discord on clips;
create trigger trg_clips_require_discord
  before insert on clips
  for each row execute function clips_require_discord();
