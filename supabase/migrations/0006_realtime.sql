-- TripSplit -- realtime.
-- Both people watch the same trip, so every table the balance or the feed
-- reads from is published. RLS still applies to what each client receives.

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

do $$
declare
  t text;
begin
  foreach t in array array['expenses', 'expense_splits', 'settlements', 'activity_log']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- DELETE events carry only the primary key unless the replica identity is
-- full; the client needs trip_id to know whether a delete concerns this trip.
alter table public.expenses       replica identity full;
alter table public.expense_splits replica identity full;
alter table public.settlements    replica identity full;
alter table public.activity_log   replica identity full;
