# TripSplit

Expense splitting for exactly two people on a trip. Mobile-first PWA — open it and know
within a second **who owes whom and how much**.

Built to the spec in `docs/spec.md`.

## Stack

- Next.js (App Router) + TypeScript + Tailwind CSS
- Supabase (Postgres + Auth + Realtime + RLS)
- All money stored as integers in minor units (agorot/cents) — no floats, ever

## Status

MVP in progress. See Section 4 of the spec for build order.

## Setup

```bash
npm install
cp .env.example .env.local   # fill in your Supabase URL + anon key
npm run dev
```
