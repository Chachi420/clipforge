-- 027: platform feedback from clippers and brands.
--
-- Signed-in users send feedback (bugs, feature requests, improvements)
-- from Dashboard → Feedback or Brand → Feedback. Admin triages it in
-- Admin → Feedback (service role): status new → planned → done / closed,
-- with an optional note the user sees.
--
-- RLS: users insert their own rows (as status 'new', no admin note) and read
-- their own rows. No user update/delete. Admin uses the service role.
--
-- Additive only. Safe to re-run.

create table if not exists platform_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id) on delete set null,
  role text not null default 'clipper',
  category text not null default 'other'
    check (category in ('bug', 'feature', 'improvement', 'other')),
  message text not null check (char_length(message) between 5 and 4000),
  rating smallint check (rating between 1 and 5),
  page text,
  status text not null default 'new'
    check (status in ('new', 'planned', 'done', 'closed')),
  admin_note text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists platform_feedback_user_idx on platform_feedback (user_id, created_at desc);
create index if not exists platform_feedback_status_idx on platform_feedback (status, created_at desc);

alter table platform_feedback enable row level security;

drop policy if exists "users submit own feedback" on platform_feedback;
create policy "users submit own feedback" on platform_feedback
  for insert with check (
    auth.uid() = user_id
    and status = 'new'
    and admin_note is null
    and reviewed_at is null
  );

drop policy if exists "users read own feedback" on platform_feedback;
create policy "users read own feedback" on platform_feedback
  for select using (auth.uid() = user_id);

notify pgrst, 'reload schema';
