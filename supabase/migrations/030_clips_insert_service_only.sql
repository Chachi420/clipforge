-- 030: clips are inserted by the server only.
--
-- uploadClips (lib/actions.ts) is the only code that creates clips, and since
-- 029 it writes them with the service role after running every check (verified
-- account, platform list, balance, 24-hour freshness). The user insert policy
-- from 021 is therefore unused by the app, and leaving it would let a signed-in
-- user create rows through the REST API without those checks. Drop it: with RLS
-- on and no insert policy, user sessions cannot insert into clips.
--
-- Run this AFTER the code that uses the service role is deployed. Run before
-- that and uploads from the old code fail, because it still inserts as the user.
-- Select and delete policies are untouched. Safe to re-run.

drop policy if exists "own clips insert" on clips;
