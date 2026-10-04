-- TripSplit -- Row Level Security.
-- Every policy resolves to: "is auth.uid() one of this trip's two people?"
-- Writes that create membership or money go through SECURITY DEFINER functions
-- (0005_rpc.sql) so their invariants are checked in one transaction; the client
-- gets direct read access plus a narrow update surface for settings.

alter table public.trips          enable row level security;
alter table public.people         enable row level security;
alter table public.trip_invites   enable row level security;
alter table public.expenses       enable row level security;
alter table public.expense_splits enable row level security;
alter table public.settlements    enable row level security;
alter table public.activity_log   enable row level security;
alter table public.currencies     enable row level security;

-- Reference data is readable by anyone signed in (and on the sign-up screen).
drop policy if exists currencies_read on public.currencies;
create policy currencies_read on public.currencies
  for select to anon, authenticated using (true);

-- Trips -----------------------------------------------------------------
drop policy if exists trips_read on public.trips;
create policy trips_read on public.trips
  for select to authenticated using (public.is_trip_member(id));

drop policy if exists trips_update on public.trips;
create policy trips_update on public.trips
  for update to authenticated
  using (public.is_trip_member(id))
  with check (public.is_trip_member(id));

-- People ----------------------------------------------------------------
drop policy if exists people_read on public.people;
create policy people_read on public.people
  for select to authenticated using (public.is_trip_member(trip_id));

-- You may rename/recolour yourself, not your partner.
drop policy if exists people_update_self on public.people;
create policy people_update_self on public.people
  for update to authenticated
  using (auth_user_id = auth.uid())
  with check (auth_user_id = auth.uid());

-- Invites ---------------------------------------------------------------
-- Reading an invite by token before joining goes through invite_preview();
-- members can see the invite they sent.
drop policy if exists trip_invites_read on public.trip_invites;
create policy trip_invites_read on public.trip_invites
  for select to authenticated using (public.is_trip_member(trip_id));

-- Expenses --------------------------------------------------------------
drop policy if exists expenses_read on public.expenses;
create policy expenses_read on public.expenses
  for select to authenticated using (public.is_trip_member(trip_id));

drop policy if exists expense_splits_read on public.expense_splits;
create policy expense_splits_read on public.expense_splits
  for select to authenticated using (
    exists (
      select 1 from public.expenses e
      where e.id = expense_splits.expense_id
        and public.is_trip_member(e.trip_id)
    )
  );

-- Settlements -----------------------------------------------------------
drop policy if exists settlements_read on public.settlements;
create policy settlements_read on public.settlements
  for select to authenticated using (public.is_trip_member(trip_id));

-- Activity log ----------------------------------------------------------
-- Append-only: written by triggers, never by the client.
drop policy if exists activity_log_read on public.activity_log;
create policy activity_log_read on public.activity_log
  for select to authenticated using (public.is_trip_member(trip_id));

-- Grants ----------------------------------------------------------------
grant usage on schema public to anon, authenticated;

grant select on public.currencies to anon, authenticated;
grant select on public.trips, public.people, public.trip_invites,
                public.expenses, public.expense_splits,
                public.settlements, public.activity_log
  to authenticated;

grant update on public.trips, public.people to authenticated;
