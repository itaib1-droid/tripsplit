-- TripSplit -- mutation API.
-- These run SECURITY DEFINER, so each one re-checks membership itself.
-- Expenses are written here rather than from the client because an expense and
-- its splits must land in ONE transaction for the "splits sum to the expense"
-- constraint to hold.

-- ---------------------------------------------------------------------------
-- Trip setup and membership
-- ---------------------------------------------------------------------------

create or replace function public.create_trip(
  p_name          text,
  p_base_currency text,
  p_display_name  text,
  p_color         text default '#FFFFFF'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_email text;
  v_trip  uuid;
begin
  if v_uid is null then
    raise exception 'You must be signed in to create a trip';
  end if;

  -- Multiple trips per person is explicitly Phase 2.
  if exists (select 1 from public.people where auth_user_id = v_uid) then
    raise exception 'You are already on a trip';
  end if;

  select email into v_email from auth.users where id = v_uid;

  insert into public.trips (name, base_currency)
  values (btrim(p_name), p_base_currency)
  returning id into v_trip;

  insert into public.people (trip_id, auth_user_id, email, name, color, member_index)
  values (v_trip, v_uid, coalesce(v_email, ''), btrim(p_display_name), p_color, 1);

  return v_trip;
end;
$$;

create or replace function public.create_invite(
  p_trip_id uuid,
  p_email   text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token   text;
  v_members integer;
begin
  if not public.is_trip_member(p_trip_id) then
    raise exception 'Only a member of this trip can invite someone';
  end if;

  select count(*) into v_members from public.people where trip_id = p_trip_id;
  if v_members >= 2 then
    raise exception 'This trip already has both of its people';
  end if;

  -- One live invite at a time; re-inviting replaces the old link.
  update public.trip_invites
  set status = 'expired'
  where trip_id = p_trip_id and status = 'pending';

  v_token := encode(extensions.gen_random_bytes(24), 'hex');

  insert into public.trip_invites (trip_id, invited_email, token)
  values (p_trip_id, lower(btrim(p_email)), v_token);

  return v_token;
end;
$$;

-- Readable before joining (the visitor is not a member yet, so RLS cannot
-- help here). Deliberately returns only what an invite screen needs to show.
create or replace function public.invite_preview(p_token text)
returns table (
  trip_name     text,
  inviter_name  text,
  invited_email text,
  status        text,
  trip_is_full  boolean
)
language sql
security definer
stable
set search_path = public
as $$
  select
    t.name,
    (select p.name from public.people p
      where p.trip_id = t.id order by p.member_index limit 1),
    i.invited_email,
    i.status,
    (select count(*) from public.people p where p.trip_id = t.id) >= 2
  from public.trip_invites i
  join public.trips t on t.id = i.trip_id
  where i.token = p_token;
$$;

create or replace function public.accept_invite(
  p_token        text,
  p_display_name text,
  p_color        text default '#FFFFFF'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_email   text;
  v_invite  public.trip_invites;
  v_members integer;
begin
  if v_uid is null then
    raise exception 'You must be signed in to join a trip';
  end if;

  select * into v_invite from public.trip_invites where token = p_token;
  if v_invite.id is null then
    raise exception 'This invite link is not valid';
  end if;
  if v_invite.status <> 'pending' then
    raise exception 'This invite link has already been used';
  end if;

  if exists (select 1 from public.people where auth_user_id = v_uid) then
    raise exception 'You are already on a trip';
  end if;

  select count(*) into v_members
  from public.people where trip_id = v_invite.trip_id;

  if v_members >= 2 then
    raise exception 'This trip already has both of its people';
  end if;

  select email into v_email from auth.users where id = v_uid;

  -- member_index 2 plus the CHECK/UNIQUE pair in the schema is what makes a
  -- third member impossible even if two people accept at the same instant.
  insert into public.people (trip_id, auth_user_id, email, name, color, member_index)
  values (v_invite.trip_id, v_uid, coalesce(v_email, ''), btrim(p_display_name), p_color, 2);

  update public.trip_invites
  set status = 'accepted', accepted_at = now()
  where id = v_invite.id;

  return v_invite.trip_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Expenses
-- ---------------------------------------------------------------------------

create or replace function public.add_expense(
  p_trip_id                uuid,
  p_description            text,
  p_category               text,
  p_amount_minor           integer,
  p_currency               text,
  p_paid_by                uuid,
  p_split_method           text,
  p_splits                 jsonb,
  p_date                   date default current_date,
  p_note                   text default null,
  p_exchange_rate          numeric default null,
  p_converted_amount_minor integer default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.is_trip_member(p_trip_id) then
    raise exception 'You are not a member of this trip';
  end if;

  if jsonb_typeof(p_splits) <> 'array' or jsonb_array_length(p_splits) = 0 then
    raise exception 'An expense needs at least one split';
  end if;

  insert into public.expenses (
    trip_id, description, category, amount_minor, currency,
    exchange_rate, converted_amount_minor, paid_by, split_method, date, note
  )
  values (
    p_trip_id, btrim(p_description), p_category, p_amount_minor, p_currency,
    p_exchange_rate, p_converted_amount_minor, p_paid_by, p_split_method,
    p_date, nullif(btrim(coalesce(p_note, '')), '')
  )
  returning id into v_id;

  insert into public.expense_splits (expense_id, person_id, share_minor)
  select v_id, (s->>'person_id')::uuid, (s->>'share_minor')::integer
  from jsonb_array_elements(p_splits) s;

  return v_id;
end;
$$;

create or replace function public.update_expense(
  p_expense_id             uuid,
  p_description            text,
  p_category               text,
  p_amount_minor           integer,
  p_currency               text,
  p_paid_by                uuid,
  p_split_method           text,
  p_splits                 jsonb,
  p_date                   date,
  p_note                   text default null,
  p_exchange_rate          numeric default null,
  p_converted_amount_minor integer default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_trip uuid;
begin
  select trip_id into v_trip from public.expenses where id = p_expense_id;
  if v_trip is null then
    raise exception 'That expense no longer exists';
  end if;
  if not public.is_trip_member(v_trip) then
    raise exception 'You are not a member of this trip';
  end if;

  if jsonb_typeof(p_splits) <> 'array' or jsonb_array_length(p_splits) = 0 then
    raise exception 'An expense needs at least one split';
  end if;

  update public.expenses set
    description            = btrim(p_description),
    category               = p_category,
    amount_minor           = p_amount_minor,
    currency               = p_currency,
    exchange_rate          = p_exchange_rate,
    converted_amount_minor = p_converted_amount_minor,
    paid_by                = p_paid_by,
    split_method           = p_split_method,
    date                   = p_date,
    note                   = nullif(btrim(coalesce(p_note, '')), '')
  where id = p_expense_id;

  -- Splits are replaced wholesale, never patched -- the deferred constraint
  -- re-verifies the total at commit.
  delete from public.expense_splits where expense_id = p_expense_id;

  insert into public.expense_splits (expense_id, person_id, share_minor)
  select p_expense_id, (s->>'person_id')::uuid, (s->>'share_minor')::integer
  from jsonb_array_elements(p_splits) s;

  return p_expense_id;
end;
$$;

create or replace function public.delete_expense(p_expense_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_trip uuid;
begin
  select trip_id into v_trip from public.expenses where id = p_expense_id;
  if v_trip is null then
    return;
  end if;
  if not public.is_trip_member(v_trip) then
    raise exception 'You are not a member of this trip';
  end if;

  delete from public.expenses where id = p_expense_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Settlements
-- ---------------------------------------------------------------------------

create or replace function public.add_settlement(
  p_trip_id      uuid,
  p_from_person  uuid,
  p_to_person    uuid,
  p_amount_minor integer,
  p_method       text,
  p_date         date default current_date
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_base text;
  v_id   uuid;
begin
  if not public.is_trip_member(p_trip_id) then
    raise exception 'You are not a member of this trip';
  end if;

  select base_currency into v_base from public.trips where id = p_trip_id;

  insert into public.settlements (
    trip_id, from_person, to_person, amount_minor, currency, method, date
  )
  values (
    p_trip_id, p_from_person, p_to_person, p_amount_minor, v_base, p_method, p_date
  )
  returning id into v_id;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function public.create_trip(text, text, text, text) from public;
revoke all on function public.create_invite(uuid, text) from public;
revoke all on function public.accept_invite(text, text, text) from public;
revoke all on function public.add_expense(uuid, text, text, integer, text, uuid, text, jsonb, date, text, numeric, integer) from public;
revoke all on function public.update_expense(uuid, text, text, integer, text, uuid, text, jsonb, date, text, numeric, integer) from public;
revoke all on function public.delete_expense(uuid) from public;
revoke all on function public.add_settlement(uuid, uuid, uuid, integer, text, date) from public;

grant execute on function public.create_trip(text, text, text, text) to authenticated;
grant execute on function public.create_invite(uuid, text) to authenticated;
grant execute on function public.accept_invite(text, text, text) to authenticated;
grant execute on function public.add_expense(uuid, text, text, integer, text, uuid, text, jsonb, date, text, numeric, integer) to authenticated;
grant execute on function public.update_expense(uuid, text, text, integer, text, uuid, text, jsonb, date, text, numeric, integer) to authenticated;
grant execute on function public.delete_expense(uuid) to authenticated;
grant execute on function public.add_settlement(uuid, uuid, uuid, integer, text, date) to authenticated;

-- The invite screen must work for a visitor who has not joined yet.
grant execute on function public.invite_preview(text) to anon, authenticated;
grant execute on function public.is_trip_member(uuid) to authenticated;
grant execute on function public.current_person_id(uuid) to authenticated;
