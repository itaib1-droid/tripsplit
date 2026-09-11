-- TripSplit - hardening.
-- The partnerships table (created fresh in 0011) picked up Supabase's default
-- anon SELECT grant. RLS is enabled and already returns nothing to anon, so no
-- data was exposed (the table holds only an id and a timestamp), but every
-- other table denies anon at the grant level too. Match that. Idempotent.
revoke all on public.partnerships from anon;

-- Belt and braces: make sure RLS is on for all app tables.
alter table public.partnerships       enable row level security;
alter table public.partnership_members enable row level security;
alter table public.partnership_invites enable row level security;
