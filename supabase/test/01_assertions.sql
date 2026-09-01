-- TripSplit — database integrity assertions.
-- Each block either passes quietly or aborts the run. Run via
-- supabase/test/run-local-verify.sh against a throwaway local Postgres.

create table if not exists test_ctx (k text primary key, v text);
-- The RLS section runs as `authenticated`, which still needs the scratch ids.
grant select on test_ctx to authenticated;

-- Helper: assert that a statement is rejected.
create or replace function test_rejects(p_sql text, p_label text)
returns void language plpgsql as $$
begin
  begin
    execute p_sql;
    -- Force deferred constraint triggers to fire inside this subtransaction.
    set constraints all immediate;
    raise exception 'ASSERT FAILED: % was allowed but should have been rejected', p_label;
  exception
    when others then
      if sqlerrm like 'ASSERT FAILED:%' then
        raise;
      end if;
      raise notice 'ok  %  (rejected: %)', p_label, sqlerrm;
  end;
  set constraints all deferred;
end;
$$;

create or replace function test_assert(p_condition boolean, p_label text)
returns void language plpgsql as $$
begin
  if p_condition then
    raise notice 'ok  %', p_label;
  else
    raise exception 'ASSERT FAILED: %', p_label;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Fixtures: three auth users
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'daniel@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'maya@example.com'),
  ('33333333-3333-3333-3333-333333333333', 'intruder@example.com')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 1. Trip creation and the 2-member cap
-- ---------------------------------------------------------------------------
set tripsplit.test_uid = '11111111-1111-1111-1111-111111111111';

do $$
declare v_trip uuid; v_token text;
begin
  v_trip := public.create_trip('Bali 2026', 'ILS', 'Daniel', '#F5F5F5');
  insert into test_ctx values ('trip', v_trip::text)
    on conflict (k) do update set v = excluded.v;

  v_token := public.create_invite(v_trip, 'maya@example.com');
  insert into test_ctx values ('token', v_token)
    on conflict (k) do update set v = excluded.v;

  perform test_assert(
    (select count(*) from public.people where trip_id = v_trip) = 1,
    'trip starts with one member');
end $$;

set tripsplit.test_uid = '22222222-2222-2222-2222-222222222222';

do $$
declare v_trip uuid;
begin
  v_trip := public.accept_invite((select v from test_ctx where k = 'token'), 'Maya', '#A3A3A3');
  perform test_assert(
    (select count(*) from public.people where trip_id = v_trip) = 2,
    'partner joins as the second member');
  perform test_assert(
    (select status from public.trip_invites where trip_id = v_trip) = 'accepted',
    'invite is marked accepted');
end $$;

-- A third member must be impossible at the DATABASE level, not just in the UI.
set tripsplit.test_uid = '33333333-3333-3333-3333-333333333333';

do $$
declare v_trip uuid := (select v::uuid from test_ctx where k = 'trip');
begin
  -- Via the normal path: the invite is spent.
  perform test_rejects(
    format('select public.accept_invite(%L, %L, %L)',
           (select v from test_ctx where k = 'token'), 'Intruder', '#FFFFFF'),
    '3rd member via a used invite');

  -- Via a raw insert with a fresh slot number: CHECK forbids index 3.
  perform test_rejects(
    format('insert into public.people (trip_id, auth_user_id, email, name, color, member_index)
            values (%L, %L, %L, %L, %L, 3)',
           v_trip, '33333333-3333-3333-3333-333333333333',
           'intruder@example.com', 'Intruder', '#FFFFFF'),
    '3rd member via raw insert with member_index 3');

  -- Via a raw insert racing for slot 2: UNIQUE forbids it.
  perform test_rejects(
    format('insert into public.people (trip_id, auth_user_id, email, name, color, member_index)
            values (%L, %L, %L, %L, %L, 2)',
           v_trip, '33333333-3333-3333-3333-333333333333',
           'intruder@example.com', 'Intruder', '#FFFFFF'),
    '3rd member racing into slot 2');
end $$;

-- ---------------------------------------------------------------------------
-- 2. Expenses: the splits-sum-to-the-expense invariant
-- ---------------------------------------------------------------------------
set tripsplit.test_uid = '11111111-1111-1111-1111-111111111111';

do $$
declare
  v_trip   uuid := (select v::uuid from test_ctx where k = 'trip');
  v_daniel uuid;
  v_maya   uuid;
  v_exp    uuid;
begin
  select id into v_daniel from public.people where trip_id = v_trip and member_index = 1;
  select id into v_maya   from public.people where trip_id = v_trip and member_index = 2;
  insert into test_ctx values ('daniel', v_daniel::text) on conflict (k) do update set v = excluded.v;
  insert into test_ctx values ('maya', v_maya::text) on conflict (k) do update set v = excluded.v;

  -- A well-formed base-currency expense.
  v_exp := public.add_expense(
    v_trip, 'Dinner', 'food', 29600, 'ILS', v_daniel, 'equal',
    jsonb_build_array(
      jsonb_build_object('person_id', v_daniel, 'share_minor', 14800),
      jsonb_build_object('person_id', v_maya,   'share_minor', 14800)),
    current_date, null, null, null);
  insert into test_ctx values ('expense', v_exp::text) on conflict (k) do update set v = excluded.v;

  perform test_assert(
    (select count(*) from public.expense_splits where expense_id = v_exp) = 2,
    'expense written with both splits');

  -- Splits that do not add up must be rejected.
  perform test_rejects(
    format('select public.add_expense(%L, %L, %L, 10000, %L, %L, %L,
              jsonb_build_array(
                jsonb_build_object(''person_id'', %L, ''share_minor'', 4000),
                jsonb_build_object(''person_id'', %L, ''share_minor'', 4000)),
              current_date, null, null, null)',
           v_trip, 'Bad split', 'food', 'ILS', v_daniel, 'equal', v_daniel, v_maya),
    'expense whose splits total less than the amount');

  perform test_rejects(
    format('select public.add_expense(%L, %L, %L, 10000, %L, %L, %L,
              jsonb_build_array(
                jsonb_build_object(''person_id'', %L, ''share_minor'', 9000),
                jsonb_build_object(''person_id'', %L, ''share_minor'', 9000)),
              current_date, null, null, null)',
           v_trip, 'Bad split', 'food', 'ILS', v_daniel, 'equal', v_daniel, v_maya),
    'expense whose splits total more than the amount');

  -- Editing the amount without fixing the splits must be rejected too.
  perform test_rejects(
    format('update public.expenses set amount_minor = 50000 where id = %L', v_exp),
    'amount edited out from under its splits');
end $$;

-- ---------------------------------------------------------------------------
-- 3. Cross-currency rules
-- ---------------------------------------------------------------------------
do $$
declare
  v_trip   uuid := (select v::uuid from test_ctx where k = 'trip');
  v_daniel uuid := (select v::uuid from test_ctx where k = 'daniel');
  v_maya   uuid := (select v::uuid from test_ctx where k = 'maya');
  v_exp    uuid;
begin
  -- USD on an ILS trip with no rate / no converted amount: rejected.
  perform test_rejects(
    format('select public.add_expense(%L, %L, %L, 8000, %L, %L, %L,
              jsonb_build_array(
                jsonb_build_object(''person_id'', %L, ''share_minor'', 4000),
                jsonb_build_object(''person_id'', %L, ''share_minor'', 4000)),
              current_date, null, null, null)',
           v_trip, 'Unconverted', 'food', 'USD', v_daniel, 'equal', v_daniel, v_maya),
    'foreign-currency expense with no exchange rate');

  -- With a rate and a converted amount: accepted, and stored as given.
  v_exp := public.add_expense(
    v_trip, 'Taxi', 'transport', 8000, 'USD', v_maya, 'equal',
    jsonb_build_array(
      jsonb_build_object('person_id', v_daniel, 'share_minor', 4000),
      jsonb_build_object('person_id', v_maya,   'share_minor', 4000)),
    current_date, null, 3.7, 29600);

  perform test_assert(
    (select converted_amount_minor from public.expenses where id = v_exp) = 29600,
    'converted amount is stored at entry time, not recomputed');

  -- A base-currency expense must not carry a stale rate.
  perform test_assert(
    (select exchange_rate is null from public.expenses
      where id = (select v::uuid from test_ctx where k = 'expense')),
    'base-currency expense keeps no exchange rate');
end $$;

-- ---------------------------------------------------------------------------
-- 4. Settlements
-- ---------------------------------------------------------------------------
do $$
declare
  v_trip   uuid := (select v::uuid from test_ctx where k = 'trip');
  v_daniel uuid := (select v::uuid from test_ctx where k = 'daniel');
  v_maya   uuid := (select v::uuid from test_ctx where k = 'maya');
begin
  perform public.add_settlement(v_trip, v_maya, v_daniel, 5000, 'cash', current_date);

  perform test_assert(
    (select currency from public.settlements where trip_id = v_trip limit 1) = 'ILS',
    'settlement is forced to the trip base currency');

  perform test_rejects(
    format('insert into public.settlements (trip_id, from_person, to_person,
              amount_minor, currency, method) values (%L, %L, %L, 5000, ''USD'', ''cash'')',
           v_trip, v_maya, v_daniel),
    'settlement in a non-base currency');

  perform test_rejects(
    format('insert into public.settlements (trip_id, from_person, to_person,
              amount_minor, currency, method) values (%L, %L, %L, 5000, ''ILS'', ''cash'')',
           v_trip, v_maya, v_maya),
    'settlement from a person to themselves');
end $$;

-- ---------------------------------------------------------------------------
-- 5. Base currency is frozen once money exists
-- ---------------------------------------------------------------------------
do $$
declare v_trip uuid := (select v::uuid from test_ctx where k = 'trip');
begin
  perform test_rejects(
    format('update public.trips set base_currency = ''USD'' where id = %L', v_trip),
    'base currency changed after expenses exist');

  perform test_assert(
    (select true from public.trips where id = v_trip and name = 'Bali 2026'),
    'trip name is still editable');
end $$;

-- ---------------------------------------------------------------------------
-- 6. Activity log is written automatically
-- ---------------------------------------------------------------------------
do $$
declare
  v_trip uuid := (select v::uuid from test_ctx where k = 'trip');
  v_exp  uuid := (select v::uuid from test_ctx where k = 'expense');
begin
  perform test_assert(
    (select count(*) from public.activity_log
      where trip_id = v_trip and action = 'added_expense') = 2,
    'adding an expense logs it');

  perform test_assert(
    (select count(*) from public.activity_log
      where trip_id = v_trip and action = 'settled') = 1,
    'settling logs it');

  update public.expenses set description = 'Dinner out' where id = v_exp;
  perform test_assert(
    (select summary from public.activity_log
      where trip_id = v_trip and action = 'edited_expense'
      order by created_at desc limit 1) = 'Daniel renamed Dinner to Dinner out',
    'renaming logs a readable summary');

  perform public.update_expense(
    v_exp, 'Dinner out', 'food', 30000, 'ILS',
    (select v::uuid from test_ctx where k = 'daniel'), 'equal',
    jsonb_build_array(
      jsonb_build_object('person_id', (select v::uuid from test_ctx where k = 'daniel'), 'share_minor', 15000),
      jsonb_build_object('person_id', (select v::uuid from test_ctx where k = 'maya'),   'share_minor', 15000)),
    current_date, null, null, null);

  perform test_assert(
    (select summary from public.activity_log
      where trip_id = v_trip and action = 'edited_expense'
      order by created_at desc limit 1) = 'Daniel edited Dinner out — ₪296.00 → ₪300.00',
    'an amount change logs the before and after');
end $$;

-- ---------------------------------------------------------------------------
-- 7. Row Level Security
-- ---------------------------------------------------------------------------
set role authenticated;

set tripsplit.test_uid = '11111111-1111-1111-1111-111111111111';
do $$
declare v_trip uuid := (select v::uuid from test_ctx where k = 'trip');
begin
  perform test_assert((select count(*) from public.trips) = 1, 'member sees their trip');
  perform test_assert((select count(*) from public.expenses) = 2, 'member sees the expenses');
  perform test_assert((select count(*) from public.expense_splits) = 4, 'member sees the splits');
  perform test_assert((select count(*) from public.settlements) = 1, 'member sees the settlement');
  perform test_assert((select count(*) from public.activity_log) > 0, 'member sees the activity log');
end $$;

set tripsplit.test_uid = '33333333-3333-3333-3333-333333333333';
do $$
begin
  perform test_assert((select count(*) from public.trips) = 0, 'non-member sees no trips');
  perform test_assert((select count(*) from public.people) = 0, 'non-member sees no people');
  perform test_assert((select count(*) from public.expenses) = 0, 'non-member sees no expenses');
  perform test_assert((select count(*) from public.expense_splits) = 0, 'non-member sees no splits');
  perform test_assert((select count(*) from public.settlements) = 0, 'non-member sees no settlements');
  perform test_assert((select count(*) from public.activity_log) = 0, 'non-member sees no activity');
end $$;

-- A non-member cannot write through the API either.
do $$
declare v_trip uuid := (select v::uuid from test_ctx where k = 'trip');
begin
  perform test_rejects(
    format('select public.add_expense(%L, ''Sneaky'', ''food'', 1000, ''ILS'', %L, ''equal'',
              jsonb_build_array(jsonb_build_object(''person_id'', %L, ''share_minor'', 1000)),
              current_date, null, null, null)',
           v_trip, (select v::uuid from test_ctx where k = 'daniel'),
           (select v::uuid from test_ctx where k = 'daniel')),
    'non-member adding an expense');

  perform test_rejects(
    format('select public.delete_expense(%L)', (select v::uuid from test_ctx where k = 'expense')),
    'non-member deleting an expense');
end $$;

-- The activity log is append-only, even for a member.
set tripsplit.test_uid = '11111111-1111-1111-1111-111111111111';
do $$
begin
  perform test_rejects(
    'delete from public.activity_log',
    'member deleting activity history');
  perform test_rejects(
    format('insert into public.activity_log (trip_id, action, summary)
            values (%L, ''settled'', ''forged'')', (select v::uuid from test_ctx where k = 'trip')),
    'member forging an activity entry');
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- 8. Delete cascades cleanly
-- ---------------------------------------------------------------------------
do $$
declare v_exp uuid := (select v::uuid from test_ctx where k = 'expense');
begin
  perform public.delete_expense(v_exp);
  perform test_assert(
    (select count(*) from public.expense_splits where expense_id = v_exp) = 0,
    'deleting an expense removes its splits');
  perform test_assert(
    (select count(*) from public.activity_log where action = 'deleted_expense') = 1,
    'deleting an expense is logged');

  -- The deleted expense must leave exactly one line behind, not its whole history.
  perform test_assert(
    (select count(*) from public.activity_log
      where expense_id = v_exp and action in ('added_expense', 'edited_expense')) = 0,
    'deleting an expense clears its added/edited entries');
  perform test_assert(
    (select count(*) from public.activity_log
      where expense_id = v_exp and action = 'deleted_expense') = 1,
    'deleting an expense leaves exactly one entry');

  -- The OTHER expense's history must be untouched.
  perform test_assert(
    (select count(*) from public.activity_log
      where action = 'added_expense') >= 1,
    'other expenses keep their history');
end $$;

\echo ''
\echo '================================'
\echo ' ALL DATABASE ASSERTIONS PASSED'
\echo '================================'
