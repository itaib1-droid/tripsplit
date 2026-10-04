#!/usr/bin/env bash
# Full chain: pre-migration Bali seed -> all migrations (through 0015) ->
# isolation (03) + money-integrity (04) + RLS/constraints (05) assertions.
#
# Needs a Postgres 16+ reachable at $PGHOST:$PGPORT as $PGUSER. The test DB is
# created as UTF8 (template0) so the chr()-encoded currency symbols in the
# migrations apply even when the cluster's default locale is C — which is how
# CI (a plain postgres:16 service container) and a throwaway local cluster both
# tend to be set up.
set -euo pipefail

# Local convenience: prefer Homebrew's psql if present. Harmless in CI, where
# psql is already on PATH and this directory simply doesn't exist.
[ -d /opt/homebrew/opt/postgresql@16/bin ] && export PATH=/opt/homebrew/opt/postgresql@16/bin:$PATH
export LANG=C LC_ALL=C

PGHOST="${PGHOST:-127.0.0.1}"
PGPORT="${PGPORT:-55432}"
PGUSER="${PGUSER:-postgres}"
export PGHOST PGPORT PGUSER PGPASSWORD="${PGPASSWORD:-}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DB="${DB:-tripsplit_full_test}"
R() { psql -v ON_ERROR_STOP=1 -q "$@"; }

R -d postgres -c "drop database if exists ${DB};"
R -d postgres -c "create database ${DB} template template0 encoding 'UTF8' lc_collate 'C' lc_ctype 'C';"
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
echo "--> RLS + constraints assertions (05)"
R -d "$DB" -f "$ROOT/supabase/test/05_rls_and_constraints_assertions.sql" | grep -E "ok |CONSTRAINTS|ASSERT"
echo "--> all integration assertions passed"
