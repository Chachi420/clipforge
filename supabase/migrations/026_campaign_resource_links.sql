-- 026: campaign resource links.
--
-- Brands attach labelled links for their clippers (a Drive folder with the
-- raw footage, brand kit, example edits…). Stored as a jsonb array of
-- {"label": text, "url": "https://…"}; at most 10, http(s) only. The app
-- validates on write (lib/resource-links.ts); the checks below are the
-- backstop. Brands may edit links at any time, before or after approval —
-- no change to the campaign transition trigger is needed.
--
-- Additive only. Safe to re-run.

alter table campaigns
  add column if not exists resource_links jsonb not null default '[]'::jsonb;

alter table campaigns drop constraint if exists campaigns_resource_links_shape;
alter table campaigns add constraint campaigns_resource_links_shape
  check (
    jsonb_typeof(resource_links) = 'array'
    and jsonb_array_length(resource_links) <= 10
  );

-- Reload PostgREST's schema cache so the API sees the new column at once.
notify pgrst, 'reload schema';
