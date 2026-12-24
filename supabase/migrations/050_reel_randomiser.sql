-- 050: randomiser campaigns (#175, #176). A brand uploads a pool of reels
-- (Drive links to finished videos); each clipper gets one random reel at a
-- time, posts it, and submits the post link tied to that reel.
--
-- Reel states (owner decisions, 25 Dec 2026):
--   Held = a row in reel_holds (one per clipper per campaign, one per reel).
--   Used = at least one live clip (pending_review / tracking / flagged) has
--          this reel_id. DERIVED, not stored: a rejection, re-approval or clip
--          delete through any path (admin panel, email link, MCP) is reflected
--          with nothing to keep in sync.
--   Free = neither.
-- claim_reel hands out a Free reel; when none is Free, a reel this clipper has
-- no live clip from, least-posted first; so the pool "resets" on its own once
-- every reel is used. FOR UPDATE SKIP LOCKED + unique(reel_id) on reel_holds
-- make two simultaneous clicks get two different reels.
--
-- RUN ORDER: BEFORE deploying the code (the code reads these objects).
-- Safe to re-run.
-- ROLLBACK: drop function claim_reel(uuid, uuid); drop table reel_holds;
--   alter table clips drop column reel_id; drop table campaign_reels;
--   alter table campaigns drop column randomiser_enabled;

begin;
set local lock_timeout = '5s';

alter table campaigns add column if not exists randomiser_enabled boolean not null default false;

create table if not exists campaign_reels (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  drive_url text not null,
  title text,
  created_at timestamptz not null default now(),
  unique (campaign_id, drive_url)
);

create table if not exists reel_holds (
  campaign_id uuid not null references campaigns(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  reel_id uuid not null references campaign_reels(id) on delete cascade,
  held_at timestamptz not null default now(),
  primary key (campaign_id, user_id),
  unique (reel_id)
);

alter table clips add column if not exists reel_id uuid references campaign_reels(id);
create index if not exists clips_reel_id_idx on clips (reel_id) where reel_id is not null;

-- Server code (service role) does every write; the reel's Drive link reaches a
-- clipper only through the server action that holds it for them.
alter table campaign_reels enable row level security;
alter table reel_holds enable row level security;
revoke all on campaign_reels, reel_holds from anon, authenticated;

-- Only server code sets which reel a clip came from.
create or replace function clips_lock_reel_id() returns trigger
language plpgsql as $$
begin
  if auth.uid() is not null and new.reel_id is distinct from old.reel_id then
    raise exception 'reel_id is set by the server';
  end if;
  return new;
end $$;
drop trigger if exists clips_lock_reel_id on clips;
create trigger clips_lock_reel_id before update on clips
  for each row execute function clips_lock_reel_id();

-- The switch needs at least one reel to go on; switching it off releases every
-- held reel. A trigger, so a brand writing the column over REST obeys too.
create or replace function campaigns_randomiser_switch() returns trigger
language plpgsql as $$
begin
  if new.randomiser_enabled and not old.randomiser_enabled
     and not exists (select 1 from campaign_reels where campaign_id = new.id) then
    raise exception 'Upload at least one reel before turning on the randomiser.';
  end if;
  if old.randomiser_enabled and not new.randomiser_enabled then
    delete from reel_holds where campaign_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists campaigns_randomiser_switch on campaigns;
create trigger campaigns_randomiser_switch before update of randomiser_enabled on campaigns
  for each row execute function campaigns_randomiser_switch();

-- Returns the clipper's reel for this campaign, holding a new one if needed.
-- No row = nothing left for them (they have posted every reel, or every other
-- reel is held). Callers check membership and that the randomiser is on.
create or replace function claim_reel(p_campaign uuid, p_user uuid)
returns table (reel_id uuid, drive_url text, title text)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_reel uuid;
begin
  select h.reel_id into v_reel from reel_holds h
   where h.campaign_id = p_campaign and h.user_id = p_user;

  if v_reel is null then
    -- ponytail: counts live clips per reel on each claim; fine for pools of
    -- thousands, add a counter column if pools get much bigger.
    select r.id into v_reel
      from campaign_reels r
     where r.campaign_id = p_campaign
       and not exists (select 1 from reel_holds h where h.reel_id = r.id)
       and not exists (select 1 from clips c where c.reel_id = r.id and c.user_id = p_user
                         and c.tracking_status in ('pending_review', 'tracking', 'flagged'))
     order by (select count(*) from clips c where c.reel_id = r.id
                 and c.tracking_status in ('pending_review', 'tracking', 'flagged')),
              random()
     limit 1
     for update of r skip locked;

    if v_reel is null then return; end if;

    insert into reel_holds (campaign_id, user_id, reel_id)
    values (p_campaign, p_user, v_reel)
    on conflict do nothing;

    -- Lost a race (a double click or another clipper): return whatever this
    -- clipper holds now, or nothing so they can click again.
    select h.reel_id into v_reel from reel_holds h
     where h.campaign_id = p_campaign and h.user_id = p_user;
  end if;

  return query select r.id, r.drive_url, r.title from campaign_reels r where r.id = v_reel;
end $$;

revoke all on function claim_reel(uuid, uuid) from public, anon, authenticated;
grant execute on function claim_reel(uuid, uuid) to service_role;

commit;
