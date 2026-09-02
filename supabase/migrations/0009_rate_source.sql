-- TripSplit - record whether an expense's rate was a live rate or an
-- approximate fallback. 100% ASCII (web SQL editors can re-encode non-ASCII).
--
-- Adding a parameter changes each function's signature, so the old signatures
-- are dropped and the functions recreated. Safe to run more than once.

-- 1. Column -------------------------------------------------------------------
alter table public.expenses
  add column if not exists rate_approximate boolean not null default false;

-- 2. add_expense --------------------------------------------------------------
drop function if exists public.add_expense(
  uuid, text, text, integer, text, uuid, text, jsonb, date, text, numeric, integer);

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
  p_rate_approximate       boolean default false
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
    paid_by, split_method, date, note
  )
  values (
    p_trip_id, btrim(p_description), p_category, p_amount_minor, p_currency,
    p_exchange_rate, p_converted_amount_minor,
    case when p_currency = (select base_currency from public.trips where id = p_trip_id)
         then false else coalesce(p_rate_approximate, false) end,
    p_paid_by, p_split_method, p_date, nullif(btrim(coalesce(p_note, '')), '')
  )
  returning id into v_id;

  insert into public.expense_splits (expense_id, person_id, share_minor)
  select v_id, (s->>'person_id')::uuid, (s->>'share_minor')::integer
  from jsonb_array_elements(p_splits) s;

  return v_id;
end;
$$;

-- 3. update_expense -----------------------------------------------------------
drop function if exists public.update_expense(
  uuid, text, text, integer, text, uuid, text, jsonb, date, text, numeric, integer);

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
  p_converted_amount_minor integer default null,
  p_rate_approximate       boolean default false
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
    rate_approximate       = case
      when p_currency = (select base_currency from public.trips where id = v_trip)
      then false else coalesce(p_rate_approximate, false) end,
    paid_by                = p_paid_by,
    split_method           = p_split_method,
    date                   = p_date,
    note                   = nullif(btrim(coalesce(p_note, '')), '')
  where id = p_expense_id;

  delete from public.expense_splits where expense_id = p_expense_id;

  insert into public.expense_splits (expense_id, person_id, share_minor)
  select p_expense_id, (s->>'person_id')::uuid, (s->>'share_minor')::integer
  from jsonb_array_elements(p_splits) s;

  return p_expense_id;
end;
$$;

-- 4. Grants (match 0005 + 0007: authenticated only, never anon) ---------------
revoke all on function public.add_expense(
  uuid, text, text, integer, text, uuid, text, jsonb, date, text, numeric, integer, boolean) from public;
revoke all on function public.update_expense(
  uuid, text, text, integer, text, uuid, text, jsonb, date, text, numeric, integer, boolean) from public;

grant execute on function public.add_expense(
  uuid, text, text, integer, text, uuid, text, jsonb, date, text, numeric, integer, boolean) to authenticated;
grant execute on function public.update_expense(
  uuid, text, text, integer, text, uuid, text, jsonb, date, text, numeric, integer, boolean) to authenticated;
