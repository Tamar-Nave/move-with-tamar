-- Move with Tamar: a membership counts from the first day of its month, also for a member who joined mid-month.
-- The join date itself stays on her profile (profiles.created_at) and is shown to the admin.
-- Also fixes the date used when a member signs in for the first time: it was the UTC date, so signing in just after
-- midnight on the 1st (Israel time) gave her the previous month's plan.
-- Run once in Supabase Dashboard > SQL Editor. Safe to run again. Undo: supabase/rollback/031_rollback.sql

begin;

-- Same as 011, except the dates.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv public.invites; first_day date;
begin
  select * into inv from public.invites where lower(email) = lower(new.email);
  if inv.email is null then
    raise exception 'not_invited';
  end if;
  insert into public.profiles (id, email, first_name, last_name, phone)
  values (new.id, new.email, inv.first_name, inv.last_name, inv.phone);
  if inv.plan is not null then
    first_day := date_trunc('month', now() at time zone 'Asia/Jerusalem')::date;
    insert into public.memberships (user_id, plan, starts_on, ends_on, status)
    values (new.id, inv.plan, first_day, (first_day + interval '1 month - 1 day')::date, 'active');
  end if;
  return new;
end $$;

-- Members who already joined mid-month: their first membership moves back to the 1st of that month. End dates and
-- registrations are not touched.
update public.memberships m
set starts_on = date_trunc('month', m.starts_on)::date
where m.starts_on <> date_trunc('month', m.starts_on)::date
  and not exists (select 1 from public.memberships o
                  where o.user_id = m.user_id and (o.created_at, o.id) < (m.created_at, m.id));

commit;

select 'OK: memberships now start on the 1st of the month' as result;
