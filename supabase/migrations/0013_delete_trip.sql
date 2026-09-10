-- TripSplit - delete a trip.
-- Removes a trip and everything in it (expenses, splits, settlements, activity
-- all cascade from the trips FK). The partnership and every OTHER trip are
-- untouched. Only a member of the trip's partnership may delete it.
-- Safe to run more than once.

-- The expense-delete activity trigger writes a "deleted expense" row keyed to
-- the trip. When the whole TRIP is being deleted, the cascade removes its
-- expenses and that INSERT would reference a trip that no longer exists -> FK
-- violation, aborting the delete. Guard the log: only write it while the trip
-- still exists (a single expense delete), and skip it during a trip cascade.
create or replace function public.log_expense_activity()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_row     public.expenses;
  v_actor   uuid;
  v_name    text;
  v_summary text;
  v_action  text;
  v_dash    text := ' ' || chr(8212) || ' ';
  v_arrow   text := ' ' || chr(8594) || ' ';
begin
  v_row := coalesce(new, old);

  -- If the trip is already gone (the whole trip is being deleted), there is
  -- nothing to log the change into. Skip quietly.
  if not exists (select 1 from public.trips where id = v_row.trip_id) then
    return null;
  end if;

  v_actor := public.current_person_id(v_row.trip_id);
  if v_actor is null then v_actor := v_row.paid_by; end if;
  select name into v_name from public.partnership_members where id = v_actor;
  v_name := coalesce(v_name, 'Someone');

  if tg_op = 'INSERT' then
    v_action := 'added_expense';
    v_summary := v_name || ' added ' || new.description || v_dash
                 || public.format_minor(new.amount_minor, new.currency);
  elsif tg_op = 'DELETE' then
    v_action := 'deleted_expense';
    v_summary := v_name || ' deleted ' || old.description || v_dash
                 || public.format_minor(old.amount_minor, old.currency);
    delete from public.activity_log where trip_id = old.trip_id and expense_id = old.id;
  else
    v_action := 'edited_expense';
    if new.amount_minor is distinct from old.amount_minor
       or new.currency is distinct from old.currency then
      v_summary := v_name || ' edited ' || new.description || v_dash
                   || public.format_minor(old.amount_minor, old.currency)
                   || v_arrow || public.format_minor(new.amount_minor, new.currency);
    elsif new.description is distinct from old.description then
      v_summary := v_name || ' renamed ' || old.description || ' to ' || new.description;
    elsif new.paid_by is distinct from old.paid_by
       or new.category is distinct from old.category
       or new.date is distinct from old.date
       or new.note is distinct from old.note
       or new.split_method is distinct from old.split_method then
      v_summary := v_name || ' edited ' || new.description;
    else
      return null;
    end if;
  end if;

  insert into public.activity_log (trip_id, actor_person_id, action, summary, expense_id)
  values (v_row.trip_id, v_actor, v_action, v_summary, v_row.id);
  return null;
end;
$$;

create or replace function public.delete_trip(p_trip_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_trip_member(p_trip_id) then
    raise exception 'You are not a member of this trip';
  end if;
  delete from public.trips where id = p_trip_id;
end;
$$;

revoke all on function public.delete_trip(uuid) from public;
grant execute on function public.delete_trip(uuid) to authenticated;
