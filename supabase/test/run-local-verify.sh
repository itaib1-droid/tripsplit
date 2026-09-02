#!/usr/bin/env bash
# Dev-only: applies the migrations to throwaway local Postgres databases and
# runs the integrity assertions, then verifies the seed on a virgin schema.
#
# Requires a local Postgres 16+ running on $PGHOST:$PGPORT (defaults below).
# Nothing here ships to Supabase — 00_shim.sql only fakes the auth surface.
set -euo pipefail

PGHOST="${PGHOST:-127.0.0.1}"
PGPORT="${PGPORT:-55432}"
PGUSER="${PGUSER:-postgres}"
DB="${DB:-tripsplit_test}"
SEED_DB="${SEED_DB:-tripsplit_seed_test}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

psql_run() {
  psql -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -v ON_ERROR_STOP=1 -q "$@"
}

MIGRATIONS=(
  "$ROOT/supabase/test/00_shim.sql"
  "$ROOT/supabase/migrations/0001_schema.sql"
  "$ROOT/supabase/migrations/0002_integrity.sql"
  "$ROOT/supabase/migrations/0003_activity.sql"
  "$ROOT/supabase/migrations/0004_policies.sql"
  "$ROOT/supabase/migrations/0005_rpc.sql"
  "$ROOT/supabase/migrations/0006_realtime.sql"
  "$ROOT/supabase/migrations/0007_encoding_and_grants_fix.sql"
  "$ROOT/supabase/migrations/0008_activity_follows_expense.sql"
  "$ROOT/supabase/migrations/0009_rate_source.sql"
  "$ROOT/supabase/migrations/0010_currencies.sql"
)

apply_migrations() {
  local db="$1"
  psql_run -d postgres -c "drop database if exists ${db};"
  psql_run -d postgres -c "create database ${db};"
  for f in "${MIGRATIONS[@]}"; do
    echo "--> [${db}] $(basename "$f")"
    psql_run -d "$db" -f "$f"
  done
}

apply_migrations "$DB"
echo "--> assertions"
psql_run -d "$DB" -f "$ROOT/supabase/test/01_assertions.sql"

# The seed runs against a virgin schema, the same way it will in a real project.
apply_migrations "$SEED_DB"
echo "--> seed"
psql_run -d "$SEED_DB" -f "$ROOT/supabase/seed.sql"
psql_run -d "$SEED_DB" -f "$ROOT/supabase/test/02_seed_assertions.sql"
