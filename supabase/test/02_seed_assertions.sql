-- Checks the seed produced a coherent trip: right shape, and every expense's
-- splits sum exactly to the expense.
do $$
declare
  v_trip     uuid;
  v_expenses integer;
  v_bad      integer;
  v_settled  integer;
begin
  select id into v_trip from public.trips where name = 'Bali 2026';
  if v_trip is null then
    raise exception 'ASSERT FAILED: seed did not create the trip';
  end if;

  if (select count(*) from public.people where trip_id = v_trip) <> 2 then
    raise exception 'ASSERT FAILED: seeded trip does not have exactly two people';
  end if;

  select count(*) into v_expenses from public.expenses where trip_id = v_trip;
  if v_expenses not between 15 and 20 then
    raise exception 'ASSERT FAILED: expected 15-20 seeded expenses, got %', v_expenses;
  end if;

  -- Every expense's splits must equal the expense exactly.
  select count(*) into v_bad
  from public.expenses e
  join (
    select expense_id, sum(share_minor) as total
    from public.expense_splits group by expense_id
  ) s on s.expense_id = e.id
  where e.trip_id = v_trip and s.total <> e.amount_minor;

  if v_bad > 0 then
    raise exception 'ASSERT FAILED: % seeded expenses have splits that do not add up', v_bad;
  end if;

  -- Mixed currency, as the spec asks for.
  if (select count(distinct currency) from public.expenses where trip_id = v_trip) < 2 then
    raise exception 'ASSERT FAILED: seed is not mixed-currency';
  end if;

  -- Every foreign-currency expense carries a rate and a converted amount.
  if exists (
    select 1 from public.expenses e
    join public.trips t on t.id = e.trip_id
    where e.trip_id = v_trip
      and e.currency <> t.base_currency
      and (e.exchange_rate is null or e.converted_amount_minor is null)
  ) then
    raise exception 'ASSERT FAILED: a seeded foreign expense is missing its conversion';
  end if;

  select count(*) into v_settled from public.settlements where trip_id = v_trip;
  if v_settled <> 1 then
    raise exception 'ASSERT FAILED: expected exactly one seeded settlement, got %', v_settled;
  end if;

  raise notice 'ok  seed: % expenses, % settlement, splits all balance', v_expenses, v_settled;
end $$;

\echo ''
\echo '================================'
\echo ' SEED VERIFIED'
\echo '================================'
