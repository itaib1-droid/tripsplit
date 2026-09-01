-- Local-only shim: recreates just enough of Supabase's auth surface so the
-- migrations and the seed can be verified in a plain Postgres container.
-- Never deployed — a real Supabase project already provides all of this.
create schema if not exists extensions;
create schema if not exists auth;
create extension if not exists "pgcrypto" with schema extensions;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
end $$;

-- Mirrors the columns supabase/seed.sql actually writes.
create table if not exists auth.users (
  instance_id             uuid,
  id                      uuid primary key default gen_random_uuid(),
  aud                     varchar(255),
  role                    varchar(255),
  email                   varchar(255) unique,
  encrypted_password      varchar(255),
  email_confirmed_at      timestamptz,
  raw_app_meta_data       jsonb,
  raw_user_meta_data      jsonb,
  created_at              timestamptz,
  updated_at              timestamptz,
  confirmation_token      varchar(255),
  recovery_token          varchar(255),
  email_change_token_new  varchar(255),
  email_change            varchar(255)
);

create table if not exists auth.identities (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid references auth.users (id) on delete cascade,
  provider_id     text,
  identity_data   jsonb,
  provider        text,
  last_sign_in_at timestamptz,
  created_at      timestamptz,
  updated_at      timestamptz
);

-- Test harness sets the "current user" via a session GUC.
create or replace function auth.uid() returns uuid
language sql stable as $$
  select nullif(current_setting('tripsplit.test_uid', true), '')::uuid;
$$;
