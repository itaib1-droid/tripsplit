-- TripSplit - money integrity: idempotency + soft deletes.
-- ASCII-only (chr() for activity punctuation). Safe to run once.

-- ===========================================================================
-- 1. Idempotency: a client-generated token dedupes double submits
-- ===========================================================================
alter table public.expenses    add column if not exists client_token uuid;
alter table public.settlements add column if not exists client_token uuid;

-- Globally unique (a UUID needs no per-trip scoping). Partial so legacy rows
-- with no token don't collide on NULL.
create unique index if not exists expenses_client_token_key
  on public.expenses (client_token) where client_token is not null;
create unique index if not exists settlements_client_token_key
  on public.settlements (client_token) where client_token is not null;

-- ===========================================================================
-- 2. Soft delete: keep the row, stamp when it was removed
-- ===========================================================================
alter table public.expenses add column if not exists deleted_at timestamptz;

create index if not exists expenses_trip_active_idx
  on public.expenses (trip_id) where deleted_at is null;

-- ===========================================================================
-- Drop the prior-signature overloads first (they lack p_client_token). Without
-- this, both the old and new functions coexist and calls become ambiguous.
drop function if exists public.add_expense(
  uuid, text, text, integer, text, uuid, text, jsonb, date, text, numeric, integer, boolean);
drop function if exists public.add_settlement(
  uuid, uuid, uuid, integer, text, date);

-- 3. add_expense: idempotent insert, splits only on a genuinely new row
-- ===========================================================================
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
  p_converted_amount_minor integer default null,
  p_rate_approximate       boolean default false,
  p_client_token           uuid default null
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
    exchange_rate, converted_amount_minor, rate_approximate,
    paid_by, split_method, date, note, client_token
  )
  values (
    p_trip_id, btrim(p_description), p_category, p_amount_minor, p_currency,
    p_exchange_rate, p_converted_amount_minor,
    case when p_currency = (select base_currency from public.trips where id = p_trip_id)
         then false else coalesce(p_rate_approximate, false) end,
    p_paid_by, p_split_method, p_date, nullif(btrim(coalesce(p_note, '')), ''),
    p_client_token
  )
  on conflict (client_token) where client_token is not null do nothing
  returning id into v_id;

  -- Conflict: this exact submission already landed. Return the existing row and
  -- do NOT re-insert splits or re-log activity.
  if v_id is null then
    select id into v_id from public.expenses where client_token = p_client_token;
    return v_id;
  end if;

  insert into public.expense_splits (expense_id, person_id, share_minor)
  select v_id, (s->>'person_id')::uuid, (s->>'share_minor')::integer
  from jsonb_array_elements(p_splits) s;

  return v_id;
end;
$$;

-- ===========================================================================
-- 4. add_settlement: same idempotency
-- ===========================================================================
create or replace function public.add_settlement(
  p_trip_id      uuid,
  p_from_person  uuid,
  p_to_person    uuid,
  p_amount_minor integer,
  p_method       text,
  p_date         date default current_date,
  p_client_token uuid default null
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
    trip_id, from_person, to_person, amount_minor, currency, method, date, client_token
  )
  values (
    p_trip_id, p_from_person, p_to_person, p_amount_minor, v_base, p_method, p_date, p_client_token
  )
  on conflict (client_token) where client_token is not null do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from public.settlements where client_token = p_client_token;
  end if;
  return v_id;
end;
$$;

-- ===========================================================================
-- 5. delete_expense: soft delete; restore_expense: undo
-- ===========================================================================
create or replace function public.delete_expense(p_expense_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_trip uuid;
begin
  select trip_id into v_trip from public.expenses
   where id = p_expense_id and deleted_at is null;
  if v_trip is null then return; end if;  -- already gone or already deleted
  if not public.is_trip_member(v_trip) then
    raise exception 'You are not a member of this trip';
  end if;
  update public.expenses set deleted_at = now() where id = p_expense_id;
end;
$$;

create or replace function public.restore_expense(p_expense_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_trip uuid;
begin
  select trip_id into v_trip from public.expenses where id = p_expense_id;
  if v_trip is null then return; end if;
  if not public.is_trip_member(v_trip) then
    raise exception 'You are not a member of this trip';
  end if;
  update public.expenses set deleted_at = null where id = p_expense_id;
end;
$$;

revoke all on function public.restore_expense(uuid) from public;
grant execute on function public.restore_expense(uuid) to authenticated;

-- ===========================================================================
-- 6. Activity trigger: a soft delete is an UPDATE; log it as a deletion, and
--    treat a restore as the undo (remove the deletion line). Don't log edits
--    on an already-deleted row.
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

  if not exists (select 1 from public.trips where id = v_row.trip_id) then
    return null;  -- trip being deleted; nothing to log into
  end if;

  v_actor := public.current_person_id(v_row.trip_id);
  if v_actor is null then v_actor := v_row.paid_by; end if;
  select name into v_name from public.partnership_members where id = v_actor;
  v_name := coalesce(v_name, 'Someone');

  if tg_op = 'INSERT' then
    v_action := 'added_expense';
    v_summary := v_name || ' added ' || new.description || v_dash
                 || public.format_minor(new.amount_minor, new.currency);

  elsif tg_op = 'DELETE' then
    -- Hard delete (only reachable via trip cascade now; guarded above).
    v_action := 'deleted_expense';
    v_summary := v_name || ' deleted ' || old.description || v_dash
                 || public.format_minor(old.amount_minor, old.currency);
    delete from public.activity_log where trip_id = old.trip_id and expense_id = old.id;

  else
    -- UPDATE. Distinguish soft delete / restore / ordinary edit.
    if old.deleted_at is null and new.deleted_at is not null then
      v_action := 'deleted_expense';
      v_summary := v_name || ' deleted ' || new.description || v_dash
                   || public.format_minor(new.amount_minor, new.currency);
    elsif old.deleted_at is not null and new.deleted_at is null then
      -- Restore (undo): remove the deletion line, log nothing new.
      delete from public.activity_log
       where trip_id = new.trip_id and expense_id = new.id and action = 'deleted_expense';
      return null;
    elsif new.deleted_at is not null then
      return null;  -- edit on an already-deleted row: ignore
    elsif new.amount_minor is distinct from old.amount_minor
       or new.currency is distinct from old.currency then
      v_action := 'edited_expense';
      v_summary := v_name || ' edited ' || new.description || v_dash
                   || public.format_minor(old.amount_minor, old.currency)
                   || v_arrow || public.format_minor(new.amount_minor, new.currency);
    elsif new.description is distinct from old.description then
      v_action := 'edited_expense';
      v_summary := v_name || ' renamed ' || old.description || ' to ' || new.description;
    elsif new.paid_by is distinct from old.paid_by
       or new.category is distinct from old.category
       or new.date is distinct from old.date
       or new.note is distinct from old.note
       or new.split_method is distinct from old.split_method then
      v_action := 'edited_expense';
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
