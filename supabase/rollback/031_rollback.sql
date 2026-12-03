-- Undo 031: a first sign-in starts the membership on that day again (the body from 011).
-- Memberships that 031 moved to the 1st stay there: their old start day is in admin_audit_log (kept 90 days).

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv public.invites; eom date;
begin
  select * into inv from public.invites where lower(email) = lower(new.email);
  if inv.email is null then
    raise exception 'not_invited';
  end if;
  insert into public.profiles (id, email, first_name, last_name, phone)
  values (new.id, new.email, inv.first_name, inv.last_name, inv.phone);
  if inv.plan is not null then
    eom := (date_trunc('month', current_date) + interval '1 month - 1 day')::date;
    insert into public.memberships (user_id, plan, starts_on, ends_on, status)
    values (new.id, inv.plan, current_date, eom, 'active');
  end if;
  return new;
end $$;
