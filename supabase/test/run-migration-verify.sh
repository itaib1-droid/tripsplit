#!/usr/bin/env bash
# Builds the pre-migration Bali state, applies 0011 + 0012, and asserts the
# partnership model + trip isolation. Needs local Postgres on 127.0.0.1:55432.
set -euo pipefail
export PATH=/opt/homebrew/opt/postgresql@16/bin:$PATH LANG=C LC_ALL=C
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DB=tripsplit_migration_test
R() { psql -h 127.0.0.1 -p 55432 -U postgres -v ON_ERROR_STOP=1 -q "$@"; }

R -d postgres -c "drop database if exists ${DB};" -c "create database ${DB};"
R -d "$DB" -f "$ROOT/supabase/test/00_shim.sql" >/dev/null
for n in 0001 0002 0003 0004 0005 0006 0007 0008 0009 0010; do
  R -d "$DB" -f "$(ls "$ROOT"/supabase/migrations/${n}_*.sql)" >/dev/null 2>&1
done
R -d "$DB" -f "$ROOT/supabase/seed.sql" >/dev/null 2>&1
echo "--> pre-migration Bali state ready"
R -d "$DB" -f "$ROOT/supabase/migrations/0011_partnerships_schema.sql" >/dev/null
echo "--> 0011 applied"
R -d "$DB" -f "$ROOT/supabase/migrations/0012_partnerships_logic.sql" >/dev/null
echo "--> 0012 applied"
R -d "$DB" -f "$ROOT/supabase/test/03_partnership_assertions.sql"
