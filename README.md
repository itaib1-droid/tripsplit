# TripSplit

Expense splitting for exactly two people on a trip. Mobile-first, installable
PWA — open it and know within a second **who owes whom and how much**.

I built it for myself and a travel partner, and we use it on our trips. It is
built to the spec in [`docs/spec.md`](docs/spec.md), and the decisions along the
way are recorded in [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Highlights

- **Correct money, always.** Amounts are integers in minor units end to end,
  with BigInt-backed currency conversion and largest-remainder splitting, so a
  split always adds up to the total. Property-based tests (fast-check) check
  those laws for any input.
- **Integrity in the database, not just the UI.** Postgres constraints,
  triggers and Row Level Security make sure each partnership only sees its own
  trips and that balances can't drift.
- **Real-time and offline.** Both partners see changes live (Supabase
  Realtime). Expenses added offline are queued in IndexedDB and replayed when
  the connection returns.
- **Tested at every layer.** Unit and property tests, SQL assertion suites
  against a real Postgres, and Playwright end-to-end tests (including a
  two-browser realtime test), all running in GitHub Actions CI.
- **Production basics.** Sentry error reporting, a health endpoint with uptime
  checks, structured logs, and scheduled encrypted database backups.

---

## Stack

| Layer | Choice |
| --- | --- |
| Frontend | Next.js 16 (App Router) + TypeScript + Tailwind v4 |
| Backend | Supabase — Postgres, Auth, Realtime, Row Level Security |
| Money | Integers in minor units end to end. No float ever touches an amount. |
| Tests | Vitest for the pure modules, SQL assertions for the database |

---

## Setup

### 1. Install

```bash
npm install
```

### 2. Create a Supabase project

Create one at [supabase.com](https://supabase.com), then copy the project URL
and the **anon** key from *Project Settings → API*.

```bash
cp .env.example .env.local
```

Fill in:

```
NEXT_PUBLIC_SUPABASE_URL=https://<your-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-anon-key>
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

`.env.local` is git-ignored. Never commit real keys, and never put the
`service_role` key in this file — the app only ever needs the anon key.

### 3. Run the migrations

In the Supabase dashboard, open the **SQL Editor** and run every file in
`supabase/migrations/` in numeric order (`0001_schema.sql` through
`0015_money_integrity.sql`).

### 4. Optional: seed sample data

`supabase/seed.sql` creates one trip, 18 mixed-currency expenses and a
settlement, so the app looks complete while you work on it.

**Development only** — it creates two accounts with a known password
(`daniel@example.com` / `maya@example.com`, both `tripsplit123`). Never run it
against a database holding real data.

### 5. Run it

```bash
npm run dev
```

---

## A note on email confirmation

Supabase projects have *Confirm email* switched on by default. With it on, a new
account must click a link before it can log in; the sign-up screen says so and
waits. For a two-person app you may prefer to switch it off under
*Authentication → Providers → Email*. Both paths work as built.

Partner invites are **shareable links** (`/join/<token>`) rather than sent
emails, because no email provider is configured. The token authorises joining,
and the two-member cap is enforced in the database regardless.

---

## Testing

A layered pyramid — each behaviour is proven at the lowest layer that can. All
three layers run in CI (`.github/workflows/ci.yml`) on every push and PR.

**Unit + property** (pure money / split / balance, no I/O):

```bash
npm test
```

Includes `src/lib/invariants.property.test.ts` — fast-check properties (pinned
seeds, so a failure is a real defect) asserting the laws that must hold for any
input: splits always reconcile to the total, conversions keep sign and scale,
and a trip's net balances always cancel.

**Integration** (real Postgres, via a local SQL harness). Needs a Postgres 16+
on `127.0.0.1:55432`; override with `PGHOST`/`PGPORT`/`PGUSER`/`PGPASSWORD`:

```bash
bash supabase/test/run-local-verify.sh   # base schema (01) + seed (02)
bash supabase/test/run-full-verify.sh    # full chain + 03 isolation,
                                         # 04 money-integrity, 05 RLS/constraints
```

`supabase/test/00_shim.sql` fakes just enough of Supabase's `auth` schema to run
locally. It is never deployed. In CI these run against a `postgres:16` service.

**E2E** (Playwright against the local Supabase stack — needs Docker):

```bash
supabase start                 # Postgres + Auth + Realtime + Mailpit, seeded
npm run test:e2e               # builds against the local stack, runs Playwright
```

Covers the core journey (login, add → delete → undo), two-browser realtime
sync, and password reset through the local mailbox. `supabase/seed_e2e.sql`
seeds two confirmed accounts (`daniel`/`maya@example.com` / `tripsplit123`).

---

## Observability

- **Error monitoring — Sentry.** Client, server and edge are initialised from
  `instrumentation-client.ts` / `sentry.server.config.ts` / `sentry.edge.config.ts`;
  server component / route / action errors are captured via `onRequestError`,
  and the error boundaries call `Sentry.captureException`, so a crash on a
  partner's phone is *reported*, not just displayed. It's a no-op until you set
  `NEXT_PUBLIC_SENTRY_DSN` (+ `SENTRY_DSN` for the server) in the environment.

  _Source maps:_ automatic upload normally comes from Sentry's `withSentryConfig`
  build plugin, which is currently incompatible with Next 16's Turbopack build
  (`@sentry/nextjs@11`). Until that's resolved, server stack traces are already
  readable; for readable *client* traces, upload maps from the Vercel build with
  `@sentry/cli` (`sentry-cli sourcemaps inject .next && sentry-cli sourcemaps
  upload .next --release "$VERCEL_GIT_COMMIT_SHA"`) using `SENTRY_ORG` /
  `SENTRY_PROJECT` / `SENTRY_AUTH_TOKEN`.

- **Uptime.** `GET /api/health` does a real anonymous DB round-trip and returns
  `200 {status:"ok"}` or `503`. `.github/workflows/uptime.yml` probes production
  every ~15 min and fails (emailing the owner) when it's down; point a dedicated
  monitor (UptimeRobot, free) at the same URL for faster alerts.

- **Speed Insights** (`@vercel/speed-insights`) reports real-user web-vitals —
  enable it for the project in the Vercel dashboard.

- **Error boundaries** (`src/app/error.tsx`, `global-error.tsx`) show a calm
  fallback and report the error (with `digest` for server correlation).

- **Structured logs** go through `src/lib/observe.ts` (`logEvent` /
  `reportError`) — one JSON line per event, secrets redacted, parseable by
  Vercel's log drain.

## Backups & recovery

Supabase's free tier has no point-in-time recovery, so take logical backups.
Run manually before a risky migration, and on a schedule via
`.github/workflows/backup.yml` (daily). The scheduled job encrypts the dump
with GPG (AES-256) before storing it as a 14-day artifact, and never uploads
the plaintext. It needs two repo secrets, `SUPABASE_DB_URL` and
`BACKUP_PASSPHRASE`, and skips itself if either is missing. Keep the
passphrase somewhere safe outside GitHub: without it a backup can't be restored.
The restore path is tested by hand: dump → restore into a fresh DB → row
counts match.

```bash
export SUPABASE_DB_URL="postgresql://backup_ro:<pw>@db.<ref>.supabase.co:5432/postgres"
./scripts/backup.sh            # -> backups/tripsplit-<stamp>.sql.gz (git-ignored)

# Restore into a database you control (never blind-restore over production):
gunzip -c backups/tripsplit-<stamp>.sql.gz | psql "<target-db-url>"

# Restoring a backup downloaded from the workflow (encrypted):
gpg --decrypt tripsplit-<stamp>.sql.gz.gpg | gunzip | psql "<target-db-url>"
```

**The backup role must be read-only AND have `BYPASSRLS`** — our money tables
have RLS enabled, and a plain read-only role sees zero rows through the
policies, producing a silently-empty backup. Create it once in the Supabase SQL
editor, then put *its* connection string in the `SUPABASE_DB_URL` secret:

```sql
create role backup_ro with login password '<strong-password>' bypassrls;
grant connect on database postgres to backup_ro;
grant usage on schema public to backup_ro;
grant select on all tables in schema public to backup_ro;
alter default privileges in schema public grant select on tables to backup_ro;
-- read-only: no insert/update/delete granted.
```

> **Artifact visibility:** artifacts of a public repository can be downloaded
> by anyone signed in to GitHub, which is why only the encrypted file is
> uploaded. To keep backups off GitHub entirely, `backup.yml` has a commented
> step that sends the same encrypted file to a private S3 or R2 bucket.

## Offline (PWA)

Installable, and offline-aware: an `OfflineBanner` appears when the connection
drops, and the service worker serves `public/offline.html` for navigations that
can't reach the network. Reads are always live — no stale balance is ever
served from cache. Expenses added while offline go into an IndexedDB write
queue and are replayed when the connection comes back (see
`e2e/offline-queue.scenarios.md` for the scenarios it's tested against).

## Environments

Production is one Supabase project + one Vercel project; `main` auto-deploys.
For a staging environment, create a **second** Supabase project and point
Vercel's Preview environment variables at it, so preview deployments never touch
production data. Keep `NEXT_PUBLIC_SITE_URL` and the Supabase redirect-URL
allowlist in sync per environment.

---

## Deployment

Import the repo at [vercel.com](https://vercel.com), set the same three
environment variables, and every push to `main` deploys. Set
`NEXT_PUBLIC_SITE_URL` to the production URL so invite links point at it, and
add that URL (plus `/auth/callback`) to the Supabase redirect-URL allowlist so
password reset works.

`vercel.json` pins the serverless functions to `fra1` (Frankfurt) to sit in the
same region as the Supabase database — each server↔DB round-trip is then a
local hop instead of a transatlantic one.

---

## Project shape

```
src/lib/money.ts        integer money arithmetic, BigInt-backed FX
src/lib/split.ts        equal / custom / percentage / shares, largest-remainder
src/lib/balance.ts      the derived balance — pure, no UI, no I/O
src/lib/currencies.ts   add a currency here (one file)
src/lib/categories.ts   add a category here (one file)
src/lib/queries.ts      server-side reads + smart defaults
src/lib/observe.ts      structured logging / error-reporting seam
src/lib/auth.ts         request-cached auth + partnership/trip context
supabase/migrations/    schema, integrity triggers, RLS, mutation API, realtime
supabase/test/          SQL assertion harness (01-05) + runners
e2e/                    Playwright specs + local-env wrapper
scripts/backup.sh       logical database backup
```

Decisions and deviations from the spec are recorded in
[`docs/DECISIONS.md`](docs/DECISIONS.md).
