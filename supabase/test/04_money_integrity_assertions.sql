-- Runs against a DB migrated through 0015. Proves idempotency, soft delete and
-- restore. Assumes the seeded Bali trip + its members exist (migrated).
create or replace function test_assert(p_condition boolean, p_label text)
returns void language plpgsql as $$
begin
  if p_condition then raise notice 'ok  %', p_label;
  else raise exception 'ASSERT FAILED: %', p_label; end if;
end; $$;

do $$
declare
  v_trip uuid; v_m1 uuid; v_m1_auth uuid;
  v_tok uuid := gen_random_uuid();
  v_id1 uuid; v_id2 uuid;
  v_exp_before integer; v_split_before integer;
begin
  select id, auth_user_id into v_m1, v_m1_auth from public.partnership_members where member_index = 1;
  select id into v_trip from public.trips order by created_at limit 1;
  perform set_config('tripsplit.test_uid', v_m1_auth::text, false);

  v_exp_before := (select count(*) from public.expenses where trip_id = v_trip);
  v_split_before := (select count(*) from public.expense_splits);

  -- Idempotency: same client_token twice -> one expense, one set of splits.
  v_id1 := public.add_expense(v_trip,'Dup test','food',9000,'ILS',v_m1,'equal',
    jsonb_build_array(jsonb_build_object('person_id',v_m1,'share_minor',9000)),
    current_date,null,null,null,false,v_tok);
  v_id2 := public.add_expense(v_trip,'Dup test','food',9000,'ILS',v_m1,'equal',
    jsonb_build_array(jsonb_build_object('person_id',v_m1,'share_minor',9000)),
    current_date,null,null,null,false,v_tok);
  perform test_assert(v_id1 = v_id2, 'same client_token returns the same expense id');
  perform test_assert(
    (select count(*) from public.expenses where trip_id = v_trip) = v_exp_before + 1,
    'duplicate submit created exactly one expense');
  perform test_assert(
    (select count(*) from public.expense_splits where expense_id = v_id1) = 1,
    'duplicate submit did not double the splits');

  -- Soft delete: row kept, excluded from active queries, logged.
  perform public.delete_expense(v_id1);
  perform test_assert(
    (select deleted_at is not null from public.expenses where id = v_id1),
    'delete_expense soft-deletes (row kept, deleted_at set)');
  perform test_assert(
    (select count(*) from public.expenses where id = v_id1 and deleted_at is null) = 0,
    'soft-deleted expense is excluded from active (deleted_at is null) reads');
  perform test_assert(
    (select count(*) from public.activity_log where expense_id = v_id1 and action = 'deleted_expense') = 1,
    'soft delete is logged');

  -- Restore: back to active, deletion log line removed.
  perform public.restore_expense(v_id1);
  perform test_assert(
    (select deleted_at is null from public.expenses where id = v_id1),
    'restore_expense clears deleted_at');
  perform test_assert(
    (select count(*) from public.activity_log where expense_id = v_id1 and action = 'deleted_expense') = 0,
    'restore removes the deletion log line (clean undo)');

  -- Stash a real id for the non-member check below (RLS hides it from them).
  perform set_config('tripsplit.test_expense', v_id1::text, false);
end $$;

-- Non-member cannot soft-delete.
set role authenticated;
select set_config('tripsplit.test_uid', '33333333-3333-3333-3333-333333333333', false);
do $$
declare v_id uuid := current_setting('tripsplit.test_expense')::uuid;
begin
  begin
    perform public.delete_expense(v_id);
    raise exception 'ASSERT FAILED: non-member was allowed to delete';
  exception when others then
    if sqlerrm like 'ASSERT FAILED:%' then raise; end if;
    raise notice 'ok  non-member cannot soft-delete (rejected: %)', sqlerrm;
  end;
end $$;
reset role;

-- Confirm (as the owner) the non-member's attempt changed nothing.
select set_config('tripsplit.test_uid', (select auth_user_id from public.partnership_members where member_index=1)::text, false);
do $$
begin
  perform test_assert(
    (select deleted_at is null from public.expenses where id = current_setting('tripsplit.test_expense')::uuid),
    'the expense a non-member tried to delete is still active');
end $$;

\echo ''
\echo '============================'
\echo ' MONEY INTEGRITY ASSERTS OK'
\echo '============================'
