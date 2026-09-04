-- TripSplit cutover: partnerships migration, wrapped in ONE transaction.
-- All-or-nothing: any error rolls the whole thing back, leaving the
-- current schema and app untouched. Run once, as a single script.

begin;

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
-- Drop the old per-trip RLS policies first - they reference trip_id, which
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

-- TripSplit - partnerships (functions, triggers, RLS).
-- Runs right after 0011. Rewrites membership to resolve through the partnership,
-- adds the one-time pairing RPCs, and re-scopes create_trip so new trips need no
-- invite. ASCII-only (chr() for the activity punctuation), same as before.

-- ===========================================================================
-- Membership helpers
-- ===========================================================================
create or replace function public.is_partnership_member(p_partnership_id uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from public.partnership_members
    where partnership_id = p_partnership_id and auth_user_id = auth.uid()
  );
$$;

-- A trip's members ARE its partnership's members.
create or replace function public.is_trip_member(p_trip_id uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (
    select 1
    from public.trips t
    join public.partnership_members m on m.partnership_id = t.partnership_id
    where t.id = p_trip_id and m.auth_user_id = auth.uid()
  );
$$;

create or replace function public.my_partnership_id()
returns uuid language sql security definer stable set search_path = public as $$
  select partnership_id from public.partnership_members
  where auth_user_id = auth.uid() limit 1;
$$;

create or replace function public.my_member_id()
returns uuid language sql security definer stable set search_path = public as $$
  select id from public.partnership_members
  where auth_user_id = auth.uid() limit 1;
$$;

-- Kept (triggers call it): the caller's member id for a trip's partnership.
create or replace function public.current_person_id(p_trip_id uuid)
returns uuid language sql security definer stable set search_path = public as $$
  select m.id
  from public.partnership_members m
  join public.trips t on t.partnership_id = m.partnership_id
  where t.id = p_trip_id and m.auth_user_id = auth.uid()
  limit 1;
$$;

-- ===========================================================================
-- Integrity triggers rewired to the partnership (they used people.trip_id)
-- ===========================================================================
create or replace function public.enforce_expense_integrity()
returns trigger language plpgsql set search_path = public as $$
declare
  v_base text;
begin
  select base_currency into v_base from public.trips where id = new.trip_id;
  if v_base is null then
    raise exception 'Expense references a trip that does not exist';
  end if;

  if not exists (
    select 1 from public.partnership_members m
    join public.trips t on t.partnership_id = m.partnership_id
    where t.id = new.trip_id and m.id = new.paid_by
  ) then
    raise exception 'paid_by must be a member of this trip';
  end if;

  if new.currency = v_base then
    new.exchange_rate := null;
    new.converted_amount_minor := null;
  else
    if new.exchange_rate is null then
      raise exception 'An expense in % on a % trip needs an exchange rate', new.currency, v_base;
    end if;
    if new.converted_amount_minor is null then
      raise exception 'An expense in % on a % trip needs a converted amount', new.currency, v_base;
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.enforce_split_person()
returns trigger language plpgsql set search_path = public as $$
begin
  if not exists (
    select 1
    from public.expenses e
    join public.trips t on t.id = e.trip_id
    join public.partnership_members m on m.partnership_id = t.partnership_id
    where e.id = new.expense_id and m.id = new.person_id
  ) then
    raise exception 'A split must belong to a member of the expense''s trip';
  end if;
  return new;
end;
$$;

create or replace function public.enforce_settlement_integrity()
returns trigger language plpgsql set search_path = public as $$
declare
  v_base text;
begin
  select base_currency into v_base from public.trips where id = new.trip_id;
  if v_base is null then
    raise exception 'Settlement references a trip that does not exist';
  end if;
  if new.currency <> v_base then
    raise exception 'Settlements must be recorded in the trip base currency (%)', v_base;
  end if;
  if not exists (
    select 1 from public.partnership_members m
    join public.trips t on t.partnership_id = m.partnership_id
    where t.id = new.trip_id and m.id = new.from_person
  ) or not exists (
    select 1 from public.partnership_members m
    join public.trips t on t.partnership_id = m.partnership_id
    where t.id = new.trip_id and m.id = new.to_person
  ) then
    raise exception 'Both people in a settlement must be members of this trip';
  end if;
  return new;
end;
$$;

-- ===========================================================================
-- Activity triggers (referenced people for names)
-- ===========================================================================
create or replace function public.log_expense_activity()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_row     public.expenses;
  v_actor   uuid;
  v_name    text;
  v_summary text;
  v_action  text;
  v_dash    text := ' ' || chr(8212) || ' ';
  v_arrow   text := ' ' || chr(8594) || ' ';
begin
  v_row := coalesce(new, old);
  v_actor := public.current_person_id(v_row.trip_id);
  if v_actor is null then v_actor := v_row.paid_by; end if;
  select name into v_name from public.partnership_members where id = v_actor;
  v_name := coalesce(v_name, 'Someone');

  if tg_op = 'INSERT' then
    v_action := 'added_expense';
    v_summary := v_name || ' added ' || new.description || v_dash
                 || public.format_minor(new.amount_minor, new.currency);
  elsif tg_op = 'DELETE' then
    v_action := 'deleted_expense';
    v_summary := v_name || ' deleted ' || old.description || v_dash
                 || public.format_minor(old.amount_minor, old.currency);
    delete from public.activity_log where trip_id = old.trip_id and expense_id = old.id;
  else
    v_action := 'edited_expense';
    if new.amount_minor is distinct from old.amount_minor
       or new.currency is distinct from old.currency then
      v_summary := v_name || ' edited ' || new.description || v_dash
                   || public.format_minor(old.amount_minor, old.currency)
                   || v_arrow || public.format_minor(new.amount_minor, new.currency);
    elsif new.description is distinct from old.description then
      v_summary := v_name || ' renamed ' || old.description || ' to ' || new.description;
    elsif new.paid_by is distinct from old.paid_by
       or new.category is distinct from old.category
       or new.date is distinct from old.date
       or new.note is distinct from old.note
       or new.split_method is distinct from old.split_method then
      v_summary := v_name || ' edited ' || new.description;
    else
      return null;
    end if;
  end if;

  insert into public.activity_log (trip_id, actor_person_id, action, summary, expense_id)
  values (v_row.trip_id, v_actor, v_action, v_summary, v_row.id);
  return null;
end;
$$;

create or replace function public.log_settlement_activity()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_from text; v_to text; v_method text;
begin
  select name into v_from from public.partnership_members where id = new.from_person;
  select name into v_to   from public.partnership_members where id = new.to_person;
  v_method := case new.method when 'cash' then 'cash'
                when 'bank_transfer' then 'bank transfer' else 'other' end;
  insert into public.activity_log (trip_id, actor_person_id, action, summary)
  values (
    new.trip_id,
    coalesce(public.current_person_id(new.trip_id), new.from_person),
    'settled',
    coalesce(v_from,'Someone') || ' settled up with ' || coalesce(v_to,'someone')
      || ' ' || chr(8212) || ' ' || public.format_minor(new.amount_minor, new.currency)
      || ' (' || v_method || ')'
  );
  return null;
end;
$$;

-- ===========================================================================
-- Pairing RPCs (one-time) + trip creation (no invite)
-- ===========================================================================
drop function if exists public.create_trip(text, text, text, text);
drop function if exists public.create_invite(uuid, text);
drop function if exists public.accept_invite(text, text, text);
drop function if exists public.invite_preview(text);

create or replace function public.create_partnership(
  p_display_name text, p_color text default '#FFFFFF'
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_email text; v_partnership uuid;
begin
  if v_uid is null then raise exception 'You must be signed in'; end if;
  if exists (select 1 from public.partnership_members where auth_user_id = v_uid) then
    raise exception 'You are already paired with a partner';
  end if;
  select email into v_email from auth.users where id = v_uid;
  insert into public.partnerships default values returning id into v_partnership;
  insert into public.partnership_members (partnership_id, auth_user_id, email, name, color, member_index)
  values (v_partnership, v_uid, coalesce(v_email,''), btrim(p_display_name), p_color, 1);
  return v_partnership;
end;
$$;

create or replace function public.create_partnership_invite(p_email text)
returns text language plpgsql security definer set search_path = public as $$
declare v_partnership uuid := public.my_partnership_id(); v_token text; v_members integer;
begin
  if v_partnership is null then raise exception 'Create your profile first'; end if;
  select count(*) into v_members from public.partnership_members where partnership_id = v_partnership;
  if v_members >= 2 then raise exception 'You already have a partner'; end if;
  update public.partnership_invites set status = 'expired'
    where partnership_id = v_partnership and status = 'pending';
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.partnership_invites (partnership_id, invited_email, token)
  values (v_partnership, lower(btrim(p_email)), v_token);
  return v_token;
end;
$$;

create or replace function public.partnership_invite_preview(p_token text)
returns table (inviter_name text, invited_email text, status text, is_full boolean)
language sql security definer stable set search_path = public as $$
  select
    (select m.name from public.partnership_members m
       where m.partnership_id = i.partnership_id order by m.member_index limit 1),
    i.invited_email,
    i.status,
    (select count(*) from public.partnership_members m where m.partnership_id = i.partnership_id) >= 2
  from public.partnership_invites i
  where i.token = p_token;
$$;

create or replace function public.accept_partnership_invite(
  p_token text, p_display_name text, p_color text default '#FFFFFF'
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_email text; v_invite public.partnership_invites; v_members integer;
begin
  if v_uid is null then raise exception 'You must be signed in to join'; end if;
  select * into v_invite from public.partnership_invites where token = p_token;
  if v_invite.id is null then raise exception 'This invite link is not valid'; end if;
  if v_invite.status <> 'pending' then raise exception 'This invite link has already been used'; end if;
  if exists (select 1 from public.partnership_members where auth_user_id = v_uid) then
    raise exception 'You are already paired with a partner';
  end if;
  select count(*) into v_members from public.partnership_members where partnership_id = v_invite.partnership_id;
  if v_members >= 2 then raise exception 'This partnership already has both people'; end if;
  select email into v_email from auth.users where id = v_uid;
  insert into public.partnership_members (partnership_id, auth_user_id, email, name, color, member_index)
  values (v_invite.partnership_id, v_uid, coalesce(v_email,''), btrim(p_display_name), p_color, 2);
  update public.partnership_invites set status = 'accepted', accepted_at = now() where id = v_invite.id;
  return v_invite.partnership_id;
end;
$$;

create or replace function public.create_trip(p_name text, p_base_currency text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_partnership uuid := public.my_partnership_id(); v_trip uuid;
begin
  if v_partnership is null then raise exception 'Pair with your partner before creating a trip'; end if;
  insert into public.trips (partnership_id, name, base_currency)
  values (v_partnership, btrim(p_name), p_base_currency)
  returning id into v_trip;
  return v_trip;
end;
$$;

-- ===========================================================================
-- RLS for the new / renamed tables
-- ===========================================================================
alter table public.partnerships enable row level security;

drop policy if exists partnerships_read on public.partnerships;
create policy partnerships_read on public.partnerships
  for select to authenticated using (public.is_partnership_member(id));

drop policy if exists partnership_members_read on public.partnership_members;
create policy partnership_members_read on public.partnership_members
  for select to authenticated using (public.is_partnership_member(partnership_id));

drop policy if exists partnership_members_update_self on public.partnership_members;
create policy partnership_members_update_self on public.partnership_members
  for update to authenticated using (auth_user_id = auth.uid()) with check (auth_user_id = auth.uid());

drop policy if exists partnership_invites_read on public.partnership_invites;
create policy partnership_invites_read on public.partnership_invites
  for select to authenticated using (public.is_partnership_member(partnership_id));

-- ===========================================================================
-- Grants
-- ===========================================================================
grant select on public.partnerships, public.partnership_members, public.partnership_invites to authenticated;
grant update on public.partnership_members to authenticated;

revoke all on function public.create_partnership(text, text) from public;
revoke all on function public.create_partnership_invite(text) from public;
revoke all on function public.accept_partnership_invite(text, text, text) from public;
revoke all on function public.create_trip(text, text) from public;

grant execute on function public.create_partnership(text, text) to authenticated;
grant execute on function public.create_partnership_invite(text) to authenticated;
grant execute on function public.accept_partnership_invite(text, text, text) to authenticated;
grant execute on function public.create_trip(text, text) to authenticated;
grant execute on function public.partnership_invite_preview(text) to anon, authenticated;
grant execute on function public.my_partnership_id() to authenticated;
grant execute on function public.my_member_id() to authenticated;
grant execute on function public.is_partnership_member(uuid) to authenticated;

commit;
