#!/usr/bin/env bash
# Full chain: pre-migration Bali seed -> all migrations (through 0015) ->
# isolation (03) + money-integrity (04) assertions. Needs local Postgres 16+.
set -euo pipefail
export PATH=/opt/homebrew/opt/postgresql@16/bin:$PATH LANG=C LC_ALL=C
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DB=tripsplit_full_test
R() { psql -h 127.0.0.1 -p 55432 -U postgres -v ON_ERROR_STOP=1 -q "$@"; }

R -d postgres -c "drop database if exists ${DB};" -c "create database ${DB};"
R -d "$DB" -f "$ROOT/supabase/test/00_shim.sql" >/dev/null
for n in 0001 0002 0003 0004 0005 0006 0007 0008 0009 0010; do
  R -d "$DB" -f "$(ls "$ROOT"/supabase/migrations/${n}_*.sql)" >/dev/null 2>&1
done
R -d "$DB" -f "$ROOT/supabase/seed.sql" >/dev/null 2>&1
echo "--> pre-migration Bali state ready"
for n in 0011 0012 0013 0014 0015; do
  R -d "$DB" -f "$(ls "$ROOT"/supabase/migrations/${n}_*.sql)" >/dev/null
  echo "--> $n applied"
done
echo "--> isolation assertions (03)"
R -d "$DB" -f "$ROOT/supabase/test/03_partnership_assertions.sql" | grep -E "ok |ISOLATION|ASSERT" | tail -3
echo "--> money-integrity assertions (04)"
R -d "$DB" -f "$ROOT/supabase/test/04_money_integrity_assertions.sql" | grep -E "ok |INTEGRITY|ASSERT"
