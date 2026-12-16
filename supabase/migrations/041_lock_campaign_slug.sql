-- 041: a campaign's slug is part of links all over the app, so it is
-- letters, numbers and dashes only, and only the service role may change it.
-- Idempotent: safe to re-run in the SQL editor.

-- Loose on purpose: slugify() in lib/brand-actions.ts can produce "--" and a
-- trailing dash. Fails to apply if an existing row breaks the rule; see them with
--   select id, slug from campaigns where slug !~ '^[a-z0-9-]+$';
alter table campaigns drop constraint if exists campaigns_slug_format;
alter table campaigns add constraint campaigns_slug_format check (slug ~ '^[a-z0-9-]+$');

create or replace function campaigns_lock_slug()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and new.slug is distinct from old.slug then
    raise exception 'a campaign''s slug cannot be changed';
  end if;
  return new;
end $$;

drop trigger if exists trg_campaigns_lock_slug on campaigns;
create trigger trg_campaigns_lock_slug
  before update of slug on campaigns
  for each row execute function campaigns_lock_slug();
