-- 037_app_events.sql
-- Results of the flows clippers depend on (sign-in, Discord link, upload,
-- verification, payout, scheduled jobs). Vercel keeps runtime logs for one
-- hour on the free plan; this keeps them for 30 days (lib/flow-log.ts prunes).
-- Server-only: RLS is on with no policies, so only the service role reads it.
-- Safe to run twice.

create table if not exists app_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  flow text not null,
  -- ok: worked. user: the person has to change something. system: our fault.
  kind text not null check (kind in ('ok', 'user', 'system')),
  reason text,
  detail text,
  user_id uuid references profiles(id) on delete cascade,
  ms int
);

create index if not exists app_events_created_at on app_events (created_at desc);
create index if not exists app_events_flow_kind on app_events (flow, kind, created_at desc);
create index if not exists app_events_user on app_events (user_id);

alter table app_events enable row level security;
revoke all on app_events from anon, authenticated;
