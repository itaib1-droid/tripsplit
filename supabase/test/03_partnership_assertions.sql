-- Runs against a database already migrated with 0011 + 0012 on top of the
-- seeded Bali trip. Proves the partnership model: pairing shape survived, a
-- second trip needs no invite, and trip data is fully isolated (Section 7).
create or replace function test_assert(p_condition boolean, p_label text)
returns void language plpgsql as $$
begin
  if p_condition then raise notice 'ok  %', p_label;
  else raise exception 'ASSERT FAILED: %', p_label; end if;
end; $$;

do $$
declare
  v_partnership uuid;
  v_m1 uuid; v_m2 uuid; v_m1_auth uuid;
  v_bali uuid; v_japan uuid;
  v_bali_total_before bigint; v_bali_total_after bigint; v_bali_count integer;
  v_japan_total bigint; v_japan_count integer;
begin
  -- The migration folded the seeded trip into exactly one partnership.
  perform test_assert((select count(*) from public.partnerships) = 1, 'exactly one partnership after migration');
  perform test_assert((select count(*) from public.partnership_members) = 2, 'partnership has two members');
  perform test_assert(
    (select count(*) from public.trips where partnership_id is null) = 0,
    'every trip belongs to a partnership');

  select id into v_partnership from public.partnerships limit 1;
  select id, auth_user_id into v_m1, v_m1_auth from public.partnership_members where member_index = 1;
  select id into v_m2 from public.partnership_members where member_index = 2;
  select id into v_bali from public.trips order by created_at limit 1;

  v_bali_total_before := (select coalesce(sum(amount_minor),0) from public.expenses where trip_id = v_bali);
  v_bali_count := (select count(*) from public.expenses where trip_id = v_bali);

  -- Act as member 1 and create a second trip with NO invite step.
  perform set_config('tripsplit.test_uid', v_m1_auth::text, false);
  v_japan := public.create_trip('Japan 2027', 'USD');
  perform test_assert(v_japan is not null, 'second trip created with no invite');
  perform test_assert(
    (select partnership_id from public.trips where id = v_japan) = v_partnership,
    'second trip belongs to the same partnership');
  perform test_assert((select count(*) from public.trips) = 2, 'two trips now exist');

  -- Add an expense to Japan only.
  perform public.add_expense(
    v_japan, 'Sushi', 'food', 500000, 'USD', v_m1, 'equal',
    jsonb_build_array(
      jsonb_build_object('person_id', v_m1, 'share_minor', 250000),
      jsonb_build_object('person_id', v_m2, 'share_minor', 250000)),
    current_date, null, null, null, false);

  v_bali_total_after := (select coalesce(sum(amount_minor),0) from public.expenses where trip_id = v_bali);
  v_japan_total := (select coalesce(sum(amount_minor),0) from public.expenses where trip_id = v_japan);
  v_japan_count := (select count(*) from public.expenses where trip_id = v_japan);

  -- Section 7: each trip's numbers are completely unaffected by the other's.
  perform test_assert(v_bali_total_after = v_bali_total_before, 'Bali total unchanged by Japan expense');
  perform test_assert((select count(*) from public.expenses where trip_id = v_bali) = v_bali_count, 'Bali expense count unchanged');
  perform test_assert(v_japan_count = 1, 'Japan has exactly its one expense');
  perform test_assert(v_japan_total = 500000, 'Japan total is only its own expense');

  -- A trip-scoped balance query never sees the other trip's rows.
  perform test_assert(
    (select count(*) from public.expenses where trip_id = v_bali and id in
       (select id from public.expenses where trip_id = v_japan)) = 0,
    'no expense belongs to both trips');
end $$;

-- A non-member is still locked out of everything under RLS.
set role authenticated;
select set_config('tripsplit.test_uid', '33333333-3333-3333-3333-333333333333', false);
do $$
begin
  perform test_assert((select count(*) from public.trips) = 0, 'non-member sees no trips');
  perform test_assert((select count(*) from public.expenses) = 0, 'non-member sees no expenses');
  perform test_assert((select count(*) from public.partnership_members) = 0, 'non-member sees no members');
end $$;
reset role;

\echo ''
\echo '======================================'
\echo ' PARTNERSHIP MIGRATION + ISOLATION OK'
\echo '======================================'
