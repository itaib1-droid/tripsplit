-- TripSplit -- data integrity.
-- Every invariant the balance depends on is enforced here, in the database,
-- so no client bug or race can produce an inconsistent balance.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Format minor units for human-readable log lines, using integer math only.
create or replace function public.format_minor(p_amount integer, p_currency text)
returns text
language plpgsql
stable
set search_path = public
as $$
declare
  v_symbol text;
  v_dec    smallint;
  v_div    integer;
  v_sign   text := '';
  v_abs    integer;
begin
  select symbol, decimals into v_symbol, v_dec
  from public.currencies where code = p_currency;

  if v_symbol is null then
    v_symbol := p_currency || ' ';
    v_dec := 2;
  end if;

  v_div := power(10, v_dec)::integer;
  if p_amount < 0 then v_sign := '-'; end if;
  v_abs := abs(p_amount);

  if v_dec = 0 then
    return v_sign || v_symbol || v_abs::text;
  end if;

  return v_sign || v_symbol || (v_abs / v_div)::text || '.'
         || lpad((v_abs % v_div)::text, v_dec, '0');
end;
$$;

-- Membership check used by every RLS policy. SECURITY DEFINER so that a
-- policy on `people` can ask about `people` without recursing.
create or replace function public.is_trip_member(p_trip_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.people
    where trip_id = p_trip_id
      and auth_user_id = auth.uid()
  );
$$;

-- The caller's person row on a given trip, or null.
create or replace function public.current_person_id(p_trip_id uuid)
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select id from public.people
  where trip_id = p_trip_id
    and auth_user_id = auth.uid()
  limit 1;
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists expenses_touch_updated_at on public.expenses;
create trigger expenses_touch_updated_at
before update on public.expenses
for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Expense integrity
-- ---------------------------------------------------------------------------

create or replace function public.enforce_expense_integrity()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_base       text;
  v_payer_trip uuid;
begin
  select base_currency into v_base from public.trips where id = new.trip_id;
  if v_base is null then
    raise exception 'Expense references a trip that does not exist';
  end if;

  select trip_id into v_payer_trip from public.people where id = new.paid_by;
  if v_payer_trip is distinct from new.trip_id then
    raise exception 'paid_by must be a member of this trip';
  end if;

  if new.currency = v_base then
    -- No conversion applies; keep the columns clean so nothing stale lingers.
    new.exchange_rate := null;
    new.converted_amount_minor := null;
  else
    if new.exchange_rate is null then
      raise exception 'An expense in % on a % trip needs an exchange rate',
        new.currency, v_base;
    end if;
    if new.converted_amount_minor is null then
      raise exception 'An expense in % on a % trip needs a converted amount',
        new.currency, v_base;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists expenses_integrity on public.expenses;
create trigger expenses_integrity
before insert or update on public.expenses
for each row execute function public.enforce_expense_integrity();

create or replace function public.enforce_split_person()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_expense_trip uuid;
  v_person_trip  uuid;
begin
  select trip_id into v_expense_trip from public.expenses where id = new.expense_id;
  select trip_id into v_person_trip from public.people where id = new.person_id;

  if v_expense_trip is null or v_person_trip is distinct from v_expense_trip then
    raise exception 'A split must belong to a member of the expense''s trip';
  end if;

  return new;
end;
$$;

drop trigger if exists expense_splits_person_check on public.expense_splits;
create trigger expense_splits_person_check
before insert or update on public.expense_splits
for each row execute function public.enforce_split_person();

-- The invariant the whole balance rests on: an expense's splits must add up to
-- the expense, exactly. Deferred so an expense and its splits can be written
-- together in one transaction and checked at commit.
create or replace function public.check_expense_splits_total()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_expense_id uuid;
  v_amount     integer;
  v_currency   text;
  v_sum        integer;
  v_count      integer;
begin
  v_expense_id := coalesce(new.expense_id, old.expense_id);

  select amount_minor, currency into v_amount, v_currency
  from public.expenses where id = v_expense_id;

  -- Expense is gone (deleted, splits cascaded): nothing to verify.
  if v_amount is null then
    return null;
  end if;

  select coalesce(sum(share_minor), 0), count(*)
  into v_sum, v_count
  from public.expense_splits where expense_id = v_expense_id;

  if v_count = 0 then
    raise exception 'Expense % has no splits', v_expense_id;
  end if;

  if v_sum <> v_amount then
    raise exception 'Splits total % but the expense is % (expense %)',
      public.format_minor(v_sum, v_currency),
      public.format_minor(v_amount, v_currency),
      v_expense_id;
  end if;

  return null;
end;
$$;

drop trigger if exists expense_splits_total_check on public.expense_splits;
create constraint trigger expense_splits_total_check
after insert or update or delete on public.expense_splits
deferrable initially deferred
for each row execute function public.check_expense_splits_total();

-- Same invariant, approached from the expense side (e.g. the amount is edited).
create or replace function public.check_expense_amount_matches_splits()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_sum   integer;
  v_count integer;
begin
  select coalesce(sum(share_minor), 0), count(*)
  into v_sum, v_count
  from public.expense_splits where expense_id = new.id;

  if v_count = 0 then
    raise exception 'Expense % has no splits', new.id;
  end if;

  if v_sum <> new.amount_minor then
    raise exception 'Splits total % but the expense is % (expense %)',
      public.format_minor(v_sum, new.currency),
      public.format_minor(new.amount_minor, new.currency),
      new.id;
  end if;

  return null;
end;
$$;

drop trigger if exists expenses_amount_matches_splits on public.expenses;
create constraint trigger expenses_amount_matches_splits
after insert or update of amount_minor on public.expenses
deferrable initially deferred
for each row execute function public.check_expense_amount_matches_splits();

-- ---------------------------------------------------------------------------
-- Settlement integrity
-- ---------------------------------------------------------------------------

create or replace function public.enforce_settlement_integrity()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_base      text;
  v_from_trip uuid;
  v_to_trip   uuid;
begin
  select base_currency into v_base from public.trips where id = new.trip_id;
  if v_base is null then
    raise exception 'Settlement references a trip that does not exist';
  end if;

  if new.currency <> v_base then
    raise exception 'Settlements must be recorded in the trip base currency (%)', v_base;
  end if;

  select trip_id into v_from_trip from public.people where id = new.from_person;
  select trip_id into v_to_trip from public.people where id = new.to_person;

  if v_from_trip is distinct from new.trip_id or v_to_trip is distinct from new.trip_id then
    raise exception 'Both people in a settlement must be members of this trip';
  end if;

  return new;
end;
$$;

drop trigger if exists settlements_integrity on public.settlements;
create trigger settlements_integrity
before insert or update on public.settlements
for each row execute function public.enforce_settlement_integrity();

-- ---------------------------------------------------------------------------
-- Base currency is fixed once money exists
-- ---------------------------------------------------------------------------
-- Every expense's converted_amount_minor was computed against the base
-- currency at entry time. Changing the base afterwards would silently
-- invalidate all of them, so it is only allowed while the trip is empty.

create or replace function public.guard_base_currency_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.base_currency is distinct from old.base_currency then
    if exists (select 1 from public.expenses where trip_id = new.id)
       or exists (select 1 from public.settlements where trip_id = new.id) then
      raise exception
        'Base currency cannot change once the trip has expenses or settlements';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trips_guard_base_currency on public.trips;
create trigger trips_guard_base_currency
before update on public.trips
for each row execute function public.guard_base_currency_change();
