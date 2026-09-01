#!/usr/bin/env bash
# Dev-only: applies the migrations to a throwaway local Postgres and runs the
# integrity assertions in supabase/test/01_assertions.sql.
#
# Requires a local Postgres 16+ already running (see the header of that file).
# Nothing here ships to Supabase — 00_shim.sql only fakes the auth surface.
set -euo pipefail

PGHOST="${PGHOST:-127.0.0.1}"
PGPORT="${PGPORT:-55432}"
PGUSER="${PGUSER:-postgres}"
DB="${DB:-tripsplit_test}"

psql_run() {
  psql -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -v ON_ERROR_STOP=1 -q "$@"
}

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

psql_run -d postgres -c "drop database if exists ${DB};"
psql_run -d postgres -c "create database ${DB};"

for f in \
  "$ROOT/supabase/test/00_shim.sql" \
  "$ROOT/supabase/migrations/0001_schema.sql" \
  "$ROOT/supabase/migrations/0002_integrity.sql" \
  "$ROOT/supabase/migrations/0003_activity.sql" \
  "$ROOT/supabase/migrations/0004_policies.sql" \
  "$ROOT/supabase/migrations/0005_rpc.sql" \
  "$ROOT/supabase/migrations/0006_realtime.sql"
do
  echo "--> $(basename "$f")"
  psql_run -d "$DB" -f "$f"
done

echo "--> assertions"
psql_run -d "$DB" -f "$ROOT/supabase/test/01_assertions.sql"
