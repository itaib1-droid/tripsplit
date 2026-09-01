# TripSplit

Expense splitting for exactly two people on a trip. Mobile-first, installable
PWA — open it and know within a second **who owes whom and how much**.

Built to the spec in [`docs/spec.md`](docs/spec.md).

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

In the Supabase dashboard, open the **SQL Editor** and run these in order:

```
supabase/migrations/0001_schema.sql
supabase/migrations/0002_integrity.sql
supabase/migrations/0003_activity.sql
supabase/migrations/0004_policies.sql
supabase/migrations/0005_rpc.sql
supabase/migrations/0006_realtime.sql
```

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

```bash
npm test            # pure money / split / balance modules
```

The database has its own assertions — the 2-member cap, the splits-sum
invariant, cross-currency rules, RLS isolation and the seed. They need a local
Postgres 16+ on `127.0.0.1:55432`:

```bash
bash supabase/test/run-local-verify.sh
```

`supabase/test/00_shim.sql` fakes just enough of Supabase's `auth` schema to run
locally. It is never deployed.

---

## Placeholders to swap before launch

Both are flagged as placeholders in the spec itself:

1. **Hero background video** — `public/hero.mp4` is not in the repo. Drop a
   short, rights-cleared travel clip there and it plays with no code change.
   Until then a gradient shows through the empty `<video>`.
2. **Hero copy** — the headline, subheading and tag in
   `src/components/Hero.tsx` are the spec's placeholder wording. Swap the
   strings; keep the classes and animation timings exactly as they are.

---

## Deployment

Import the repo at [vercel.com](https://vercel.com), set the same three
environment variables, and every push to `main` deploys. Set
`NEXT_PUBLIC_SITE_URL` to the production URL so invite links point at it.

---

## Project shape

```
src/lib/money.ts        integer money arithmetic, BigInt-backed FX
src/lib/split.ts        equal / custom / percentage / shares, largest-remainder
src/lib/balance.ts      the derived balance — pure, no UI, no I/O
src/lib/currencies.ts   add a currency here (one file)
src/lib/categories.ts   add a category here (one file)
src/lib/queries.ts      server-side reads + smart defaults
supabase/migrations/    schema, integrity triggers, RLS, mutation API, realtime
```

Decisions and deviations from the spec are recorded in
[`docs/DECISIONS.md`](docs/DECISIONS.md).
