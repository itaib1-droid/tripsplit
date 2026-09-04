-- TripSplit - partnerships (schema + data migration).
--
-- Moves the two-person pairing out of individual trips into its own concept, so
-- one partnership owns many trips. Structural, run ONCE.
--
-- SAFETY: this renames `people` -> `partnership_members` and
-- `trip_invites` -> `partnership_invites` IN PLACE, preserving every primary
-- key. Because expenses.paid_by, expense_splits.person_id,
-- settlements.from_person/to_person and activity_log.actor_person_id all
-- reference those ids, and Postgres foreign keys follow a table rename, not one
-- of those rows changes and no reference breaks. No expense, settlement or
-- activity row is touched.

-- ---------------------------------------------------------------------------
-- 1. Partnerships
-- ---------------------------------------------------------------------------
create table if not exists public.partnerships (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 2. people -> partnership_members  (rename in place; FKs to people.id follow)
-- ---------------------------------------------------------------------------
alter table public.people rename to partnership_members;

alter table public.partnership_members
  add column if not exists partnership_id uuid references public.partnerships (id) on delete cascade;

-- ---------------------------------------------------------------------------
-- 3. trip_invites -> partnership_invites
-- ---------------------------------------------------------------------------
alter table public.trip_invites rename to partnership_invites;

alter table public.partnership_invites
  add column if not exists partnership_id uuid references public.partnerships (id) on delete cascade;

-- ---------------------------------------------------------------------------
-- 4. trips gain a partnership
-- ---------------------------------------------------------------------------
alter table public.trips
  add column if not exists partnership_id uuid references public.partnerships (id) on delete cascade;

-- ---------------------------------------------------------------------------
-- 5. Data migration: fold the existing pairing into one partnership
-- ---------------------------------------------------------------------------
-- The live database has a single trip with its two members. Guard that shape,
-- then create exactly one partnership and attach the trip, its members and its
-- invite to it. The partnership-scoped UNIQUE constraints added below are the
-- backstop: if this ever ran against data that implied more than one distinct
-- pairing, adding them would fail loudly rather than merge anyone by accident.
do $$
declare
  v_partnership uuid;
  v_distinct_pairings integer;
begin
  -- Number of distinct {auth_user_id set} across trips. For the real data this
  -- is 1. Anything else means a human decision is needed, so stop.
  select count(*) into v_distinct_pairings from (
    select trip_id from public.partnership_members group by trip_id
  ) s;

  if v_distinct_pairings > 1 then
    raise exception
      'Migration expects one pairing (one trip''s worth of members); found % groups. Stopping so no data is merged blindly.',
      v_distinct_pairings;
  end if;

  insert into public.partnerships default values returning id into v_partnership;

  update public.trips                set partnership_id = v_partnership where partnership_id is null;
  update public.partnership_members  set partnership_id = v_partnership where partnership_id is null;
  update public.partnership_invites  set partnership_id = v_partnership where partnership_id is null;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Re-scope constraints from per-trip to per-partnership, drop trip_id
-- ---------------------------------------------------------------------------
-- partnership_members: the 2-person cap now lives on the partnership.
-- Drop the old per-trip RLS policies first — they reference trip_id, which
-- would otherwise block the column drop. 0012 recreates policies for the new
-- shape; between the two files RLS simply denies, which is the safe default.
drop policy if exists people_read on public.partnership_members;
drop policy if exists people_update_self on public.partnership_members;

alter table public.partnership_members drop constraint if exists people_one_slot_per_trip;
alter table public.partnership_members drop constraint if exists people_one_membership_per_user;
drop index if exists public.people_trip_id_idx;

alter table public.partnership_members alter column partnership_id set not null;
alter table public.partnership_members drop column if exists trip_id;

alter table public.partnership_members
  add constraint pm_one_slot_per_partnership unique (partnership_id, member_index);
alter table public.partnership_members
  add constraint pm_one_membership_per_user unique (partnership_id, auth_user_id);
create index if not exists partnership_members_partnership_idx
  on public.partnership_members (partnership_id);
create index if not exists partnership_members_auth_user_idx
  on public.partnership_members (auth_user_id);

-- partnership_invites: one live invite per partnership.
drop policy if exists trip_invites_read on public.partnership_invites;
drop index if exists public.trip_invites_trip_id_idx;
drop index if exists public.trip_invites_one_pending_per_trip;

alter table public.partnership_invites alter column partnership_id set not null;
alter table public.partnership_invites drop column if exists trip_id;

create index if not exists partnership_invites_partnership_idx
  on public.partnership_invites (partnership_id);
create unique index if not exists partnership_invites_one_pending
  on public.partnership_invites (partnership_id)
  where status = 'pending';

-- trips: every trip belongs to a partnership.
alter table public.trips alter column partnership_id set not null;
create index if not exists trips_partnership_idx on public.trips (partnership_id);

-- ---------------------------------------------------------------------------
-- 7. Realtime: the Trip List and profiles must update live too
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['trips', 'partnership_members'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

alter table public.trips              replica identity full;
alter table public.partnership_members replica identity full;
