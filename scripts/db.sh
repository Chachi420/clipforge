#!/usr/bin/env bash
# Local copy of the prod database (see scripts/clone-prod.py).
#   bash scripts/db.sh start    # bring it up (data is kept between stops)
#   bash scripts/db.sh stop     # shut it down, keep the data
#   bash scripts/db.sh status   # URLs + keys
#   bash scripts/db.sh psql     # SQL shell into the local copy
#   bash scripts/db.sh reclone  # wipe and re-copy fresh data from prod (read-only on prod)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SB=(npx -y supabase --workdir "$ROOT/.prod-clone")

if [ ! -d "$ROOT/.prod-clone/supabase" ] && [ "${1:-}" != "reclone" ]; then
  echo "No local copy yet. Run: bash scripts/db.sh reclone"; exit 1
fi

case "${1:-}" in
  start)
    npx -y supabase stop --project-id sb >/dev/null 2>&1 || true  # old dev stack uses the same ports
    "${SB[@]}" start
    echo "Studio http://127.0.0.1:54323 · emails http://127.0.0.1:54324" ;;
  stop)    "${SB[@]}" stop ;;
  status)  "${SB[@]}" status ;;
  psql)    docker exec -it supabase_db_prod-clone psql -U postgres ;;
  reclone) python3 -I "$ROOT/scripts/clone-prod.py" ;;
  *) sed -n '2,7p' "$0"; exit 1 ;;
esac
