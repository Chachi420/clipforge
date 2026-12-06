-- 024: personal API keys for the Wondeed MCP server (/api/mcp).
--
-- A clipper creates a key in Dashboard → Settings → AI agents and pastes it
-- into their agent (Claude, Cursor, ChatGPT…). The agent then calls
-- /api/mcp with `Authorization: Bearer wnd_…` to read that clipper's data.
--
-- Only a SHA-256 hash of the key is stored; the plain key is shown once at
-- creation. Keys are created / revoked by server actions using the service
-- role (scoped by user_id), so users get read access to their own rows only.
--
-- Additive only. Safe to re-run.

create table if not exists api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  name text not null,
  key_prefix text not null,            -- first chars of the key, for display ("wnd_a1b2c3…")
  key_hash text not null unique,       -- hex sha256 of the full key
  scopes text[] not null default array['read'],
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

create index if not exists idx_api_keys_user on api_keys(user_id, created_at desc);

alter table api_keys enable row level security;

drop policy if exists "own api keys select" on api_keys;
create policy "own api keys select" on api_keys
  for select using (user_id = auth.uid());
-- No insert / update / delete policies: writes go through the service role.
