-- TripSplit - corrective migration.
--
-- Deliberately 100% ASCII. Pasting SQL into a web editor can silently
-- re-encode non-ASCII text (a literal shekel sign arrived in the database as
-- mojibake on the first run), so anything user-visible is built with chr().
--
-- Safe to run more than once.

-- 1. Repair currency symbols -------------------------------------------------
-- chr(8362) is U+20AA, the new shekel sign.
update public.currencies set symbol = chr(8362) where code = 'ILS';
update public.currencies set symbol = '$'        where code = 'USD';

-- 2. Close the mutation API to anonymous callers ------------------------------
-- Every one of these already refuses an anonymous caller from inside the
-- function ("You must be signed in to create a trip"), which is what actually
-- protects the data. But Supabase grants EXECUTE on public functions to `anon`
-- by default, so a signed-out visitor could still reach them. Nothing in the
-- app needs that, and an endpoint that cannot be called is better than one
-- that is merely guaranteed to say no.
revoke execute on function public.create_trip(text, text, text, text) from anon;
revoke execute on function public.create_invite(uuid, text) from anon;
revoke execute on function public.accept_invite(text, text, text) from anon;
revoke execute on function public.delete_expense(uuid) from anon;
revoke execute on function public.add_expense(
  uuid, text, text, integer, text, uuid, text, jsonb, date, text, numeric, integer) from anon;
revoke execute on function public.update_expense(
  uuid, text, text, integer, text, uuid, text, jsonb, date, text, numeric, integer) from anon;
revoke execute on function public.add_settlement(
  uuid, uuid, uuid, integer, text, date) from anon;
revoke execute on function public.is_trip_member(uuid) from anon;
revoke execute on function public.current_person_id(uuid) from anon;

-- invite_preview MUST stay callable by anon: someone opening an invite link is
-- not a member yet, and may not even have an account.
grant execute on function public.invite_preview(text) to anon, authenticated;

-- 3. Close trip tables to anonymous readers -----------------------------------
-- RLS already returns nothing to `anon` (every policy is scoped TO
-- authenticated), so this changes no behaviour. It removes the default table
-- grant as well, so the lock is on the door and not only in the policy.
revoke select on public.trips, public.people, public.trip_invites,
                 public.expenses, public.expense_splits,
                 public.settlements, public.activity_log
  from anon;

-- Reference data stays public: the sign-up screen reads it before login.
grant select on public.currencies to anon, authenticated;
