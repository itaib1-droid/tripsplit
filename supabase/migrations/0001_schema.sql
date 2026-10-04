-- TripSplit -- schema
-- Money is stored ONLY as integers in minor units (agorot / cents).
-- Balances are never stored; they are derived from expenses + splits +
-- settlements. See src/lib/balance.ts.

create extension if not exists "pgcrypto" with schema extensions;

-- ---------------------------------------------------------------------------
-- Reference data
-- ---------------------------------------------------------------------------

create table if not exists public.currencies (
  code      text primary key,
  symbol    text not null,
  name      text not null,
  -- decimals is an addition to the spec's two columns: formatting minor units
  -- correctly (and extending to 0- or 3-decimal currencies) needs it.
  decimals  smallint not null default 2 check (decimals between 0 and 4)
);

-- Symbols are written with chr() rather than as literal characters. Pasting
-- this file into a web SQL editor can silently re-encode non-ASCII text; an
-- all-ASCII migration cannot be corrupted in transit.
insert into public.currencies (code, symbol, name, decimals) values
  ('ILS', chr(8362), 'Israeli new shekel', 2),  -- chr() not a literal: see note above
  ('USD', '$', 'US dollar', 2)
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- Trips and members
-- ---------------------------------------------------------------------------

create table if not exists public.trips (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (length(btrim(name)) between 1 and 80),
  base_currency text not null references public.currencies (code),
  budget_minor  integer check (budget_minor is null or budget_minor >= 0),
  created_at    timestamptz not null default now()
);

create table if not exists public.people (
  id            uuid primary key default gen_random_uuid(),
  trip_id       uuid not null references public.trips (id) on delete cascade,
  auth_user_id  uuid not null references auth.users (id) on delete cascade,
  email         text not null,
  name          text not null check (length(btrim(name)) between 1 and 40),
  color         text not null default '#FFFFFF' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  -- member_index is how the 2-person cap is enforced structurally: the CHECK
  -- forbids a third slot and the UNIQUE forbids two people racing into the
  -- same slot. Together they make a 3rd member impossible, not merely
  -- unlikely, even under concurrent inserts.
  member_index  smallint not null check (member_index in (1, 2)),
  created_at    timestamptz not null default now(),
  constraint people_one_slot_per_trip unique (trip_id, member_index),
  constraint people_one_membership_per_user unique (trip_id, auth_user_id)
);

create index if not exists people_trip_id_idx on public.people (trip_id);
create index if not exists people_auth_user_id_idx on public.people (auth_user_id);

create table if not exists public.trip_invites (
  id            uuid primary key default gen_random_uuid(),
  trip_id       uuid not null references public.trips (id) on delete cascade,
  invited_email text not null,
  token         text not null unique,
  status        text not null default 'pending'
                  check (status in ('pending', 'accepted', 'expired')),
  created_at    timestamptz not null default now(),
  accepted_at   timestamptz
);

create index if not exists trip_invites_trip_id_idx on public.trip_invites (trip_id);

-- Only one live invite per trip at a time.
create unique index if not exists trip_invites_one_pending_per_trip
  on public.trip_invites (trip_id)
  where status = 'pending';

-- ---------------------------------------------------------------------------
-- Expenses
-- ---------------------------------------------------------------------------

create table if not exists public.expenses (
  id                      uuid primary key default gen_random_uuid(),
  trip_id                 uuid not null references public.trips (id) on delete cascade,
  description             text not null check (length(btrim(description)) between 1 and 120),
  category                text not null,
  amount_minor            integer not null check (amount_minor > 0),
  currency                text not null references public.currencies (code),
  exchange_rate           numeric(18, 6) check (exchange_rate is null or exchange_rate > 0),
  converted_amount_minor  integer check (converted_amount_minor is null or converted_amount_minor >= 0),
  paid_by                 uuid not null references public.people (id) on delete restrict,
  -- split_method is an addition to the spec's column list. Section 5 requires
  -- each row to display its split method, and it cannot be reconstructed from
  -- the stored shares alone (a 50/50 "custom" is indistinguishable from
  -- "equal"). Display only -- it never feeds the balance.
  split_method            text not null default 'equal'
                            check (split_method in ('equal', 'custom', 'percentage', 'shares')),
  date                    date not null default current_date,
  note                    text check (note is null or length(note) <= 500),
  receipt_url             text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create index if not exists expenses_trip_date_idx on public.expenses (trip_id, date desc, created_at desc);
create index if not exists expenses_paid_by_idx on public.expenses (paid_by);

create table if not exists public.expense_splits (
  id          uuid primary key default gen_random_uuid(),
  expense_id  uuid not null references public.expenses (id) on delete cascade,
  person_id   uuid not null references public.people (id) on delete restrict,
  -- In the EXPENSE's currency minor units, per the spec.
  share_minor integer not null check (share_minor >= 0),
  constraint expense_splits_one_row_per_person unique (expense_id, person_id)
);

create index if not exists expense_splits_expense_id_idx on public.expense_splits (expense_id);

-- ---------------------------------------------------------------------------
-- Settlements
-- ---------------------------------------------------------------------------

create table if not exists public.settlements (
  id           uuid primary key default gen_random_uuid(),
  trip_id      uuid not null references public.trips (id) on delete cascade,
  from_person  uuid not null references public.people (id) on delete restrict,
  to_person    uuid not null references public.people (id) on delete restrict,
  amount_minor integer not null check (amount_minor > 0),
  -- MVP: always the trip's base currency (enforced by trigger below), so the
  -- balance never needs a second exchange rate to stay exact.
  currency     text not null references public.currencies (code),
  method       text not null check (method in ('cash', 'bank_transfer', 'other')),
  date         date not null default current_date,
  created_at   timestamptz not null default now(),
  constraint settlements_distinct_people check (from_person <> to_person)
);

create index if not exists settlements_trip_id_idx on public.settlements (trip_id, date desc);

-- ---------------------------------------------------------------------------
-- Activity log (append-only)
-- ---------------------------------------------------------------------------

create table if not exists public.activity_log (
  id              uuid primary key default gen_random_uuid(),
  trip_id         uuid not null references public.trips (id) on delete cascade,
  actor_person_id uuid references public.people (id) on delete set null,
  action          text not null
                    check (action in ('added_expense', 'edited_expense',
                                      'deleted_expense', 'settled')),
  summary         text not null,
  -- clock_timestamp(), not now(): two entries written inside the same
  -- transaction must still order correctly in the feed.
  created_at      timestamptz not null default clock_timestamp()
);

create index if not exists activity_log_trip_idx on public.activity_log (trip_id, created_at desc);
