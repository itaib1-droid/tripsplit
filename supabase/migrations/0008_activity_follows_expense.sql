-- TripSplit - tie activity entries to their expense.
--
-- 100% ASCII on purpose: pasting into a web SQL editor can re-encode non-ASCII
-- text, so anything user-visible is built with chr().
--
-- Deleting an expense used to leave its "added" and "edited" lines behind,
-- describing something that no longer exists. Now those are removed and a
-- single "deleted" line remains, so the other person can still see what
-- happened to the balance.

-- 1. Link activity rows to the expense they describe -------------------------
-- Deliberately no foreign key: the deletion entry has to outlive the expense
-- it refers to, and a cascade would take that entry with it.
alter table public.activity_log
  add column if not exists expense_id uuid;

create index if not exists activity_log_expense_idx
  on public.activity_log (trip_id, expense_id);

-- 2. Rewrite the trigger ------------------------------------------------------
create or replace function public.log_expense_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row     public.expenses;
  v_actor   uuid;
  v_name    text;
  v_summary text;
  v_action  text;
  v_dash    text := ' ' || chr(8212) || ' ';   -- em dash
  v_arrow   text := ' ' || chr(8594) || ' ';   -- right arrow
begin
  v_row := coalesce(new, old);

  -- Prefer the person actually performing the action; fall back to the payer
  -- so seeded/system rows still read sensibly.
  v_actor := public.current_person_id(v_row.trip_id);
  if v_actor is null then
    v_actor := v_row.paid_by;
  end if;

  select name into v_name from public.people where id = v_actor;
  v_name := coalesce(v_name, 'Someone');

  if tg_op = 'INSERT' then
    v_action := 'added_expense';
    v_summary := v_name || ' added ' || new.description || v_dash
                 || public.format_minor(new.amount_minor, new.currency);

  elsif tg_op = 'DELETE' then
    v_action := 'deleted_expense';
    v_summary := v_name || ' deleted ' || old.description || v_dash
                 || public.format_minor(old.amount_minor, old.currency);

    -- Drop the history of an expense that no longer exists. The single
    -- deletion entry inserted below is what the feed keeps.
    delete from public.activity_log
     where trip_id = old.trip_id
       and expense_id = old.id;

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
      -- Nothing a person would care about changed.
      return null;
    end if;
  end if;

  insert into public.activity_log (trip_id, actor_person_id, action, summary, expense_id)
  values (v_row.trip_id, v_actor, v_action, v_summary, v_row.id);

  return null;
end;
$$;
