-- TripSplit — development seed data (Section 7).
--
-- One trip, 18 mixed-currency expenses and one settlement, so the app looks
-- complete while it is being built.
--
-- DEVELOPMENT ONLY. It creates two accounts with a known password:
--     daniel@example.com / tripsplit123
--     maya@example.com   / tripsplit123
-- Never run this against a database that holds real data.
--
-- Runs as one statement, which matters: an expense and its splits must land in
-- the same transaction for the deferred "splits sum to the expense" constraint.

do $$
declare
  v_daniel_uid uuid := gen_random_uuid();
  v_maya_uid   uuid := gen_random_uuid();
  v_trip       uuid;
  v_daniel     uuid;
  v_maya       uuid;
  v_rate       numeric := 3.70;   -- manual USD -> ILS rate for the MVP

  -- description, category, amount_minor, currency, payer(1=Daniel,2=Maya),
  -- days_ago, split_method, daniel_share_minor (null = equal)
  v_rows constant jsonb := '[
    ["Flights to Denpasar","transport",  620000,"ILS",1,26,"equal",   null],
    ["Villa deposit",      "lodging",    450000,"ILS",2,25,"equal",   null],
    ["Airport taxi",       "transport",    9500,"ILS",1,24,"equal",   null],
    ["Warung dinner",      "food",         6400,"ILS",2,24,"equal",   null],
    ["SIM cards",          "other",        4200,"ILS",1,23,"equal",   null],
    ["Scooter rental",     "transport",    3500,"USD",2,22,"equal",   null],
    ["Snorkelling trip",   "activities",   8800,"USD",1,21,"equal",   null],
    ["Groceries",          "groceries",   12300,"ILS",2,21,"equal",   null],
    ["Coffee",             "food",         2800,"ILS",1,20,"equal",   null],
    ["Ubud day trip",      "activities",   6500,"USD",2,19,"equal",   null],
    ["Massage",            "activities",   4000,"USD",1,18,"custom",  1500],
    ["Beach club",         "food",         9900,"ILS",2,17,"equal",   null],
    ["Laundry",            "other",        2500,"ILS",1,16,"equal",   null],
    ["Surf lesson",        "activities",   5500,"USD",2,15,"custom",   3667],
    ["Sunset dinner",      "food",        14800,"ILS",1,14,"equal",   null],
    ["Souvenirs",          "shopping",     7300,"ILS",2,13,"percentage",4380],
    ["Petrol",             "transport",    1800,"ILS",1,12,"equal",   null],
    ["Farewell drinks",    "food",         8600,"ILS",2,11,"equal",   null]
  ]'::jsonb;

  v_row        jsonb;
  v_amount     integer;
  v_currency   text;
  v_payer      uuid;
  v_expense    uuid;
  v_converted  integer;
  v_rate_used  numeric;
  v_d_share    integer;
  v_m_share    integer;
begin
  if exists (select 1 from public.trips where name = 'Bali 2026') then
    raise notice 'Seed already applied — skipping.';
    return;
  end if;

  -- Two real auth accounts, so both sides of the app can be exercised.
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

  insert into public.trips (name, base_currency)
  values ('Bali 2026', 'ILS')
  returning id into v_trip;

  insert into public.people (trip_id, auth_user_id, email, name, color, member_index)
  values (v_trip, v_daniel_uid, 'daniel@example.com', 'Daniel', '#7DD3FC', 1)
  returning id into v_daniel;

  insert into public.people (trip_id, auth_user_id, email, name, color, member_index)
  values (v_trip, v_maya_uid, 'maya@example.com', 'Maya', '#FCA5A5', 2)
  returning id into v_maya;

  insert into public.trip_invites (trip_id, invited_email, token, status, accepted_at)
  values (v_trip, 'maya@example.com',
          encode(extensions.gen_random_bytes(24), 'hex'), 'accepted', now());

  for v_row in select * from jsonb_array_elements(v_rows)
  loop
    v_amount   := (v_row ->> 2)::integer;
    v_currency := v_row ->> 3;
    v_payer    := case when (v_row ->> 4)::int = 1 then v_daniel else v_maya end;

    if v_currency = 'ILS' then
      v_rate_used := null;
      v_converted := null;
    else
      v_rate_used := v_rate;
      -- Integer conversion, rounded half-up: (amount * rate*10^6 + 5*10^5) / 10^6
      v_converted := ((v_amount::bigint * (v_rate * 1000000)::bigint + 500000)
                      / 1000000)::integer;
    end if;

    -- Daniel's share; Maya takes the remainder so the two always sum exactly.
    v_d_share := coalesce((v_row ->> 7)::integer, v_amount / 2);
    v_m_share := v_amount - v_d_share;

    insert into public.expenses (
      trip_id, description, category, amount_minor, currency,
      exchange_rate, converted_amount_minor, paid_by, split_method, date
    ) values (
      v_trip, v_row ->> 0, v_row ->> 1, v_amount, v_currency,
      v_rate_used, v_converted, v_payer, v_row ->> 6,
      current_date - ((v_row ->> 5)::int)
    )
    returning id into v_expense;

    insert into public.expense_splits (expense_id, person_id, share_minor)
    values (v_expense, v_daniel, v_d_share),
           (v_expense, v_maya,   v_m_share);
  end loop;

  -- One partial settlement, so the trip has history without being square.
  insert into public.settlements (
    trip_id, from_person, to_person, amount_minor, currency, method, date
  ) values (
    v_trip, v_maya, v_daniel, 50000, 'ILS', 'bank_transfer', current_date - 10
  );

  raise notice 'Seeded "Bali 2026": 18 expenses, 1 settlement.';
  raise notice 'Log in as daniel@example.com or maya@example.com (password: tripsplit123).';
end $$;
