#!/usr/bin/env bash
#
# Back up the TripSplit database to a timestamped, gzipped SQL file.
#
# Why this exists: on Supabase's free tier automated backups are limited and
# there's no point-in-time recovery, so a cheap, regular logical backup is the
# safety net for the couple's data. Run it before any risky migration, and on a
# schedule (cron / a laptop launchd job) for routine safety.
#
# Setup:
#   export SUPABASE_DB_URL="postgresql://postgres:<pw>@db.<ref>.supabase.co:5432/postgres"
#     (Supabase dashboard -> Project Settings -> Database -> Connection string -> URI.
#      Use the session/direct connection, not the transaction pooler, for pg_dump.)
#   Never commit that URL. backups/ is git-ignored.
#
# Usage:
#   ./scripts/backup.sh            # writes backups/tripsplit-<stamp>.sql.gz
#   ./scripts/backup.sh /some/dir  # choose the output directory
#
# Restore (into a database you control — NEVER blind-restore over production):
#   gunzip -c backups/tripsplit-<stamp>.sql.gz | psql "<target-db-url>"
#
# pg_dump's major version must be >= the server's (Supabase is currently
# Postgres 15-17). If you hit "server version mismatch", use a newer client,
# e.g. Homebrew's: PATH="/opt/homebrew/opt/postgresql@16/bin:$PATH".
set -euo pipefail

: "${SUPABASE_DB_URL:?Set SUPABASE_DB_URL to your Supabase Postgres connection URI}"

OUT_DIR="${1:-backups}"
mkdir -p "$OUT_DIR"
STAMP="$(date +%Y%m%d-%H%M%S)"
FILE="$OUT_DIR/tripsplit-$STAMP.sql.gz"

# --schema=public: the app's own data and objects. Supabase manages auth/storage
# schemas itself, so they are intentionally left out of the logical backup.
pg_dump "$SUPABASE_DB_URL" \
  --schema=public \
  --no-owner \
  --no-privileges \
  | gzip > "$FILE"

SIZE="$(du -h "$FILE" | cut -f1)"
echo "Backup written: $FILE ($SIZE)"

# Prune: keep the 14 most recent backups in this directory.
ls -1t "$OUT_DIR"/tripsplit-*.sql.gz 2>/dev/null | tail -n +15 | xargs -r rm -f
