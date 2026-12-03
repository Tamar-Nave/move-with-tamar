-- Undo 032: no trigger on edited classes, and a first sign-in works as in 031.
-- The two new columns of invites stay (the app reads them); they are simply not used.

begin;

drop trigger if exists on_class_changed on public.classes;
drop function if exists public.class_changed();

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

commit;
