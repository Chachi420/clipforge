#!/usr/bin/env python3
"""Clone the live Supabase DB into a local Docker Supabase stack, using only read-only access.

Needs: `npx supabase login` done once, Docker running. Prod is only ever SELECTed from.
    python3 scripts/clone-prod.py
Output in .prod-clone/ (gitignored): REAL user data, never commit or share it.
Not copied: Storage files (prod has no buckets), sessions/refresh tokens (everyone logs in fresh).
"""
import json
import secrets
import subprocess
import sys
from pathlib import Path

PROJECT_REF = "rjmcrrfzidyjsddwdhlf"  # live project (Seoul), NOT the paused "wondeed" one
ROOT = Path(__file__).resolve().parent.parent
DIR = ROOT / ".prod-clone"
DB_CONTAINER = "supabase_db_prod-clone"  # supabase init names the project after the folder
AUTH_TABLES = ["auth.users", "auth.identities"]
SB = ["npx", "-y", "supabase"]


def prod_query(sql: str) -> list[dict]:
    f = DIR / "_q.sql"
    f.write_text(sql)
    out = subprocess.run([*SB, "db", "query", f"--remote={PROJECT_REF}", "--read-only", "-f", str(f)],
                         cwd=DIR, capture_output=True, text=True)
    try:
        return json.loads(out.stdout)["rows"]
    except (json.JSONDecodeError, KeyError):
        sys.exit(f"prod query failed:\n{out.stdout[-2000:]}\n{out.stderr[-2000:]}")


def local_psql(sql: str) -> str:
    out = subprocess.run(["docker", "exec", "-i", DB_CONTAINER, "psql", "-U", "postgres", "-d", "postgres",
                          "-v", "ON_ERROR_STOP=1", "-qAt"], input=sql, capture_output=True, text=True)
    if out.returncode:
        sys.exit(f"local restore failed:\n{out.stderr[-3000:]}")
    return out.stdout


def dollar(s: str) -> str:
    tag = f"$d{secrets.token_hex(6)}$"  # random tag can't collide with data
    return f"{tag}{s}{tag}"


def export() -> tuple[list[str], dict[str, list]]:
    print("→ reading prod schema…")
    ddl = [r["ddl"] for r in prod_query((ROOT / "scripts/prod-schema.sql").read_text())]
    tables = [d.split()[2] for d in ddl if d.startswith("create table ")] + AUTH_TABLES
    data = {}
    for t in tables:
        rows = prod_query(f"select coalesce(json_agg(x), '[]'::json) as d from {t} x")[0]["d"]
        data[t] = rows
        print(f"  {t}: {len(rows)} rows")
    (DIR / "schema.sql").write_text("\n".join(ddl) + "\n")
    (DIR / "data.json").write_text(json.dumps(data))
    return ddl, data


def start_local_stack() -> None:
    if not list((DIR / "supabase").glob("config.*")):
        subprocess.run([*SB, "init", "--force"], cwd=DIR, stdin=subprocess.DEVNULL, check=True)
    subprocess.run([*SB, "stop", "--project-id", "sb"], cwd=DIR)  # old dev stack uses the same ports; volume kept
    subprocess.run([*SB, "stop", "--no-backup"], cwd=DIR)          # wipe any previous clone
    subprocess.run([*SB, "start"], cwd=DIR, check=True)


# Inserts only columns that exist both in the prod rows and the local table (local auth may be a newer version).
LOAD_FN = """
create function pg_temp.load(tbl regclass, keys text[], data json) returns void language plpgsql as $f$
declare cols text;
begin
  select string_agg(quote_ident(attname), ', ') into cols from pg_attribute
  where attrelid = tbl and attnum > 0 and not attisdropped and attgenerated = '' and attname = any(keys);
  execute format('insert into %s (%s) select %s from json_populate_recordset(null::%s, $1)', tbl, cols, cols, tbl)
  using data;
end $f$;
"""


def restore(ddl: list[str], data: dict[str, list]) -> None:
    print("→ restoring into local…")
    parts = ["begin;", "set session_replication_role = replica;", *ddl, LOAD_FN]
    for t, rows in data.items():
        if rows:
            keys = "array[" + ", ".join(f"'{k}'" for k in rows[0]) + "]"
            parts.append(f"select pg_temp.load('{t}', {keys}, {dollar(json.dumps(rows))});")
    parts.append("commit;")
    local_psql("\n".join(parts))


def verify(data: dict[str, list]) -> None:
    print("→ verifying row counts (prod export vs local)…")
    sql = " union all ".join(f"select '{t}', count(*) from {t}" for t in data)
    local = dict(line.split("|") for line in local_psql(sql + ";").split())
    bad = [t for t, rows in data.items() if int(local[t]) != len(rows)]
    for t in bad:
        print(f"  MISMATCH {t}: prod {len(data[t])} vs local {local[t]}")
    print("  all tables match" if not bad else f"  {len(bad)} table(s) differ")


def main() -> None:
    DIR.mkdir(exist_ok=True)
    ddl, data = export()
    start_local_stack()
    restore(ddl, data)
    verify(data)
    print("✓ done. Studio http://127.0.0.1:54323 · magic-link emails http://127.0.0.1:54324")
    subprocess.run([*SB, "status", "-o", "env"], cwd=DIR)


if __name__ == "__main__":
    main()
