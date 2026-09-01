-- Local-only shim: recreates just enough of Supabase's auth surface so the
-- migrations can be verified in a plain Postgres container. Never deployed.
create schema if not exists extensions;
create schema if not exists auth;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
end $$;

create table if not exists auth.users (
  id    uuid primary key default gen_random_uuid(),
  email text unique
);

-- Test harness sets the "current user" via a session GUC.
create or replace function auth.uid() returns uuid
language sql stable as $$
  select nullif(current_setting('tripsplit.test_uid', true), '')::uuid;
$$;
