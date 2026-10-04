#!/usr/bin/env bash
# Runs a command (next build / next start) with the environment pointed at the
# LOCAL Supabase stack. NEXT_PUBLIC_* are inlined into the client bundle at
# build time, so the browser's realtime client connects to local Supabase only
# when BOTH the build and the server run through this wrapper.
set -euo pipefail

# API_URL + ANON_KEY come straight from the running local stack. Use a
# PATH-installed CLI (CI, via supabase/setup-cli) if present, else npx (local).
if command -v supabase >/dev/null 2>&1; then SB="supabase"; else SB="npx --yes supabase"; fi
eval "$($SB status -o env | grep -E '^(API_URL|ANON_KEY)=')"

export NEXT_PUBLIC_SUPABASE_URL="${API_URL:?supabase is not running (run: supabase start)}"
export NEXT_PUBLIC_SUPABASE_ANON_KEY="${ANON_KEY:?anon key missing from supabase status}"
export NEXT_PUBLIC_SITE_URL="http://localhost:3000"

exec "$@"
