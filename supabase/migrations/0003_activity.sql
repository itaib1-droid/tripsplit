-- TripSplit - activity log.
-- Summary punctuation uses chr() rather than literal em dash / arrow, so the
-- file stays pure ASCII and cannot be re-encoded by a web SQL editor.
-- Written by triggers rather than by the client, so a change can never happen
-- without being logged, and both people always see the same history.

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
    v_summary := v_name || ' added ' || new.description || ' ' || chr(8212) || ' '
                 || public.format_minor(new.amount_minor, new.currency);

  elsif tg_op = 'DELETE' then
    v_action := 'deleted_expense';
    v_summary := v_name || ' deleted ' || old.description || ' ' || chr(8212) || ' '
                 || public.format_minor(old.amount_minor, old.currency);

  else
    v_action := 'edited_expense';

    if new.amount_minor is distinct from old.amount_minor
       or new.currency is distinct from old.currency then
      v_summary := v_name || ' edited ' || new.description || ' ' || chr(8212) || ' '
                   || public.format_minor(old.amount_minor, old.currency)
                   || ' ' || chr(8594) || ' ' || public.format_minor(new.amount_minor, new.currency);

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

  insert into public.activity_log (trip_id, actor_person_id, action, summary)
  values (v_row.trip_id, v_actor, v_action, v_summary);

  return null;
end;
$$;

drop trigger if exists expenses_activity on public.expenses;
create trigger expenses_activity
after insert or update or delete on public.expenses
for each row execute function public.log_expense_activity();

create or replace function public.log_settlement_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_from   text;
  v_to     text;
  v_method text;
begin
  select name into v_from from public.people where id = new.from_person;
  select name into v_to from public.people where id = new.to_person;

  v_method := case new.method
                when 'cash' then 'cash'
                when 'bank_transfer' then 'bank transfer'
                else 'other'
              end;

  insert into public.activity_log (trip_id, actor_person_id, action, summary)
  values (
    new.trip_id,
    coalesce(public.current_person_id(new.trip_id), new.from_person),
    'settled',
    coalesce(v_from, 'Someone') || ' settled up with ' || coalesce(v_to, 'someone')
      || ' ' || chr(8212) || ' ' || public.format_minor(new.amount_minor, new.currency)
      || ' (' || v_method || ')'
  );

  return null;
end;
$$;

drop trigger if exists settlements_activity on public.settlements;
create trigger settlements_activity
after insert on public.settlements
for each row execute function public.log_settlement_activity();
