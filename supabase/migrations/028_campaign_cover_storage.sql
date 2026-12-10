-- 028: upload campaign thumbnails (cover images) instead of only pasting a link.
--
-- Public Storage bucket "campaign-covers". Signed-in users upload into a
-- folder named after their own user id (<uid>/<random>.jpg); anyone can view
-- (covers appear on public campaign cards). 5 MB max, images only.
-- The resulting public URL is saved in campaigns.cover_url (migration 025).
--
-- Safe to re-run.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'campaign-covers',
  'campaign-covers',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "campaign covers: upload own folder" on storage.objects;
create policy "campaign covers: upload own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'campaign-covers' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "campaign covers: update own folder" on storage.objects;
create policy "campaign covers: update own folder" on storage.objects
  for update to authenticated
  using (bucket_id = 'campaign-covers' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "campaign covers: delete own folder" on storage.objects;
create policy "campaign covers: delete own folder" on storage.objects
  for delete to authenticated
  using (bucket_id = 'campaign-covers' and (storage.foldername(name))[1] = auth.uid()::text);
