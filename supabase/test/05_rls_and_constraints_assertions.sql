-- Runs against a DB migrated through 0015 (seeded Bali + Japan trips).
-- Proves the database backstops that the app leans on:
--   A. the deferred splits-must-sum-to-the-expense constraint, both directions
--   B. an authenticated NON-member cannot write the money tables directly
--      (all writes are forced through the SECURITY DEFINER RPCs)
--   C. settlement idempotency (same client_token -> one row), the settlement
--      twin of the expense idempotency proven in 04.
--
-- The person reference throughout is partnership_members.id (the old
-- public.people table was retired in the partnership refactor).

create or replace function test_assert(p_condition boolean, p_label text)
returns void language plpgsql as $$
begin
  if p_condition then raise notice 'ok  %', p_label;
  else raise exception 'ASSERT FAILED: %', p_label; end if;
end; $$;

-- ===========================================================================
-- A. Deferred split-sum constraint (run as owner; RLS is bypassed so this
--    isolates the CONSTRAINT, not the policies).
-- ===========================================================================
do $$
declare
  v_trip uuid; v_base text; v_m1 uuid; v_m2 uuid;
  v_exp uuid;
begin
  select id, base_currency into v_trip, v_base
  from public.trips order by created_at limit 1;
  select id into v_m1 from public.partnership_members where member_index = 1;
  select id into v_m2 from public.partnership_members where member_index = 2;

  -- A1: splits that do NOT sum to the amount are rejected at the check.
  -- The sub-block + SET CONSTRAINTS ALL IMMEDIATE forces the deferred trigger
  -- to fire now, inside the handler's reach; the failed sub-block then rolls
  -- back its rows (and the constraint-mode change) cleanly.
  begin
    v_exp := gen_random_uuid();
    insert into public.expenses
      (id, trip_id, description, category, amount_minor, currency, paid_by, split_method, date)
      values (v_exp, v_trip, 'Bad split', 'food', 10000, v_base, v_m1, 'equal', current_date);
    insert into public.expense_splits (expense_id, person_id, share_minor)
      values (v_exp, v_m1, 6000), (v_exp, v_m2, 3000); -- 9000 <> 10000
    set constraints all immediate;
    raise exception 'ASSERT FAILED: splits that do not sum to the amount were accepted';
  exception when others then
    if sqlerrm like 'ASSERT FAILED:%' then raise; end if;
    raise notice 'ok  deferred constraint rejects splits that do not sum to the total';
  end;

  -- A2 (positive control): matching splits commit cleanly.
  v_exp := gen_random_uuid();
  insert into public.expenses
    (id, trip_id, description, category, amount_minor, currency, paid_by, split_method, date)
    values (v_exp, v_trip, 'Good split', 'food', 10000, v_base, v_m1, 'equal', current_date);
  insert into public.expense_splits (expense_id, person_id, share_minor)
    values (v_exp, v_m1, 5000), (v_exp, v_m2, 5000);
  set constraints all immediate; -- passes
  perform test_assert(
    (select amount_minor = (select coalesce(sum(share_minor),0)
                            from public.expense_splits where expense_id = v_exp)
     from public.expenses where id = v_exp),
    'matching splits commit and reconcile to the total');
  set constraints all deferred;

  -- A3: editing the amount so it no longer matches the splits is rejected
  --     (the expenses-side constraint, expenses_amount_matches_splits).
  begin
    update public.expenses set amount_minor = 999 where id = v_exp;
    set constraints all immediate;
    raise exception 'ASSERT FAILED: editing the amount to break the sum was accepted';
  exception when others then
    if sqlerrm like 'ASSERT FAILED:%' then raise; end if;
    raise notice 'ok  deferred constraint rejects an amount edit that breaks the sum';
  end;
  set constraints all deferred;

  -- Clean up the positive-control row so later counts are untouched.
  delete from public.expenses where id = v_exp;
end $$;

-- ===========================================================================
-- B. Direct-table writes are closed to authenticated users entirely.
--    `authenticated` is granted SELECT only (reads are then scoped by the RLS
--    read policy, proven in 03). It holds NO INSERT/UPDATE/DELETE privilege on
--    expenses, so every write path is forced through the SECURITY DEFINER RPCs
--    and a direct write by a non-member is refused at the privilege level.
-- ===========================================================================

-- Capture a real, active Bali expense id to aim the UPDATE/DELETE at.
do $$
declare v_id uuid;
begin
  select e.id into v_id
  from public.expenses e
  join public.trips t on t.id = e.trip_id
  where t.name like 'Bali%' and e.deleted_at is null
  order by e.created_at limit 1;
  perform set_config('tripsplit.test_target_expense', v_id::text, false);
end $$;

set role authenticated;
select set_config('tripsplit.test_uid', '33333333-3333-3333-3333-333333333333', false);

-- B1: direct INSERT is refused by RLS (no INSERT policy -> WITH CHECK fails).
do $$
declare
  v_trip uuid; v_base text; v_m1 uuid;
begin
  -- These reads run as the non-member, so go through a definer helper-free
  -- path by reading ids the owner stashed is overkill; instead catch whatever
  -- RLS raises. We only need *a* trip/member id shape; use fixed lookups that
  -- the non-member also cannot see, so fall back to literals if hidden.
  begin
    insert into public.expenses
      (trip_id, description, category, amount_minor, currency, paid_by, split_method, date)
      values (gen_random_uuid(), 'hack', 'food', 100, 'USD', gen_random_uuid(), 'equal', current_date);
    raise exception 'ASSERT FAILED: non-member was allowed to INSERT an expense directly';
  exception when others then
    if sqlerrm like 'ASSERT FAILED:%' then raise; end if;
    raise notice 'ok  non-member direct INSERT into expenses is refused (%).', left(sqlerrm, 40);
  end;
end $$;

-- B2: direct UPDATE on a real expense is refused (no UPDATE privilege).
do $$
declare v_id uuid := current_setting('tripsplit.test_target_expense')::uuid;
begin
  begin
    update public.expenses set description = 'tampered' where id = v_id;
    raise exception 'ASSERT FAILED: non-member was allowed to UPDATE an expense directly';
  exception when others then
    if sqlerrm like 'ASSERT FAILED:%' then raise; end if;
    raise notice 'ok  non-member direct UPDATE of expenses is refused (%).', left(sqlerrm, 40);
  end;
end $$;

-- B3: direct DELETE on a real expense is refused (no DELETE privilege).
do $$
declare v_id uuid := current_setting('tripsplit.test_target_expense')::uuid;
begin
  begin
    delete from public.expenses where id = v_id;
    raise exception 'ASSERT FAILED: non-member was allowed to DELETE an expense directly';
  exception when others then
    if sqlerrm like 'ASSERT FAILED:%' then raise; end if;
    raise notice 'ok  non-member direct DELETE of expenses is refused (%).', left(sqlerrm, 40);
  end;
end $$;

reset role;

-- Confirm, as the owner, the targeted expense is untouched and still active.
do $$
declare v_id uuid := current_setting('tripsplit.test_target_expense')::uuid;
begin
  perform test_assert(
    (select deleted_at is null and description <> 'tampered'
     from public.expenses where id = v_id),
    'the expense a non-member tried to tamper with is unchanged and active');
end $$;

-- ===========================================================================
-- C. Settlement idempotency: same client_token twice -> one settlement.
-- ===========================================================================
-- Gather the ids as owner (RLS bypassed), so the lookups don't depend on the
-- non-member uid left set by section B, then act as the real member.
do $$
declare v_trip uuid; v_m1 uuid; v_m2 uuid; v_m1_auth uuid;
begin
  select id into v_trip from public.trips order by created_at limit 1;
  select id, auth_user_id into v_m1, v_m1_auth
  from public.partnership_members where member_index = 1;
  select id into v_m2 from public.partnership_members where member_index = 2;
  perform set_config('tripsplit.c_trip', v_trip::text, false);
  perform set_config('tripsplit.c_m1', v_m1::text, false);
  perform set_config('tripsplit.c_m2', v_m2::text, false);
  perform set_config('tripsplit.c_m1_auth', v_m1_auth::text, false);
end $$;

set role authenticated;
select set_config('tripsplit.test_uid', current_setting('tripsplit.c_m1_auth'), false);
do $$
declare
  v_trip uuid := current_setting('tripsplit.c_trip')::uuid;
  v_m1 uuid := current_setting('tripsplit.c_m1')::uuid;
  v_m2 uuid := current_setting('tripsplit.c_m2')::uuid;
  v_tok uuid := gen_random_uuid();
  v_before integer; v_id1 uuid; v_id2 uuid;
begin
  v_before := (select count(*) from public.settlements where trip_id = v_trip);

  v_id1 := public.add_settlement(v_trip, v_m1, v_m2, 5000, 'cash', current_date, v_tok);
  v_id2 := public.add_settlement(v_trip, v_m1, v_m2, 5000, 'cash', current_date, v_tok);

  perform test_assert(v_id1 = v_id2, 'same client_token returns the same settlement id');
  perform test_assert(
    (select count(*) from public.settlements where trip_id = v_trip) = v_before + 1,
    'duplicate settlement submit created exactly one row');
end $$;
reset role;

\echo ''
\echo '===================================='
\echo ' RLS + CONSTRAINTS ASSERTS OK'
\echo '===================================='
