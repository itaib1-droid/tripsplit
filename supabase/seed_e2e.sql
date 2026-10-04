-- Post-migration seed for the LOCAL Supabase stack and the Playwright E2E
-- suite. The local stack runs every migration FIRST, then this file, so it
-- targets the final (partnership) schema -- unlike supabase/seed.sql, which
-- the SQL verify harness applies mid-chain against the original schema.
--
-- Deterministic on purpose: fixed user ids and amounts so tests can assert
-- exact figures. Two confirmed accounts share one partnership and two trips.
--
--   daniel@example.com / tripsplit123   (member 1)
--   maya@example.com   / tripsplit123   (member 2)

do $$
declare
  v_daniel_uid uuid := '11111111-1111-1111-1111-111111111111';
  v_maya_uid   uuid := '22222222-2222-2222-2222-222222222222';
  v_partnership uuid;
  v_daniel uuid;
  v_maya   uuid;
  v_bali   uuid;
  v_japan  uuid;
  v_exp    uuid;
begin
  if exists (select 1 from public.trips where name = 'Bali 2026') then
    raise notice 'E2E seed already applied -- skipping.';
    return;
  end if;

  -- Two real auth accounts (confirmed), so both sides of the pairing can log in.
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values
    ('00000000-0000-0000-0000-000000000000', v_daniel_uid, 'authenticated',
     'authenticated', 'daniel@example.com',
     extensions.crypt('tripsplit123', extensions.gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', v_maya_uid, 'authenticated',
     'authenticated', 'maya@example.com',
     extensions.crypt('tripsplit123', extensions.gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');

  insert into auth.identities (
    user_id, provider_id, identity_data, provider,
    last_sign_in_at, created_at, updated_at
  ) values
    (v_daniel_uid, v_daniel_uid::text,
     jsonb_build_object('sub', v_daniel_uid::text, 'email', 'daniel@example.com'),
     'email', now(), now(), now()),
    (v_maya_uid, v_maya_uid::text,
     jsonb_build_object('sub', v_maya_uid::text, 'email', 'maya@example.com'),
     'email', now(), now(), now());

  -- One partnership, two members.
  insert into public.partnerships default values returning id into v_partnership;

  insert into public.partnership_members
    (partnership_id, auth_user_id, email, name, color, member_index)
  values (v_partnership, v_daniel_uid, 'daniel@example.com', 'Daniel', '#7DD3FC', 1)
  returning id into v_daniel;

  insert into public.partnership_members
    (partnership_id, auth_user_id, email, name, color, member_index)
  values (v_partnership, v_maya_uid, 'maya@example.com', 'Maya', '#FCA5A5', 2)
  returning id into v_maya;

  -- Two trips: Bali has history; Japan is empty (good for add-on-empty tests).
  insert into public.trips (partnership_id, name, base_currency)
  values (v_partnership, 'Bali 2026', 'ILS') returning id into v_bali;
  insert into public.trips (partnership_id, name, base_currency)
  values (v_partnership, 'Japan 2027', 'JPY') returning id into v_japan;

  -- Bali expenses, all in the base currency (ILS) so no FX is involved; each
  -- split 50/50 so the deferred sum constraint is satisfied at commit.
  insert into public.expenses
    (trip_id, description, category, amount_minor, currency, paid_by, split_method, date)
  values (v_bali, 'Dinner at the beach', 'food', 12000, 'ILS', v_daniel, 'equal', current_date - 3)
  returning id into v_exp;
  insert into public.expense_splits (expense_id, person_id, share_minor)
  values (v_exp, v_daniel, 6000), (v_exp, v_maya, 6000);

  insert into public.expenses
    (trip_id, description, category, amount_minor, currency, paid_by, split_method, date)
  values (v_bali, 'Scooter rental', 'transport', 8000, 'ILS', v_maya, 'equal', current_date - 2)
  returning id into v_exp;
  insert into public.expense_splits (expense_id, person_id, share_minor)
  values (v_exp, v_daniel, 4000), (v_exp, v_maya, 4000);

  insert into public.expenses
    (trip_id, description, category, amount_minor, currency, paid_by, split_method, date)
  values (v_bali, 'Snorkelling trip', 'activities', 10000, 'ILS', v_daniel, 'equal', current_date - 1)
  returning id into v_exp;
  insert into public.expense_splits (expense_id, person_id, share_minor)
  values (v_exp, v_daniel, 5000), (v_exp, v_maya, 5000);

  -- Net so far: Daniel paid 22000, Maya paid 8000, each owes 15000.
  -- => Maya owes Daniel 7000 (70.00). One partial settlement leaves a remainder.
  insert into public.settlements
    (trip_id, from_person, to_person, amount_minor, currency, method, date)
  values (v_bali, v_maya, v_daniel, 2000, 'ILS', 'bank_transfer', current_date);

  raise notice 'E2E seed applied: Bali (3 expenses, 1 settlement) + empty Japan.';
end $$;
