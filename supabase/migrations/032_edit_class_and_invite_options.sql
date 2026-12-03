-- Move with Tamar: (1) an invitation can give a personal number of entries and start from next month.
-- (2) Editing a class: more places are offered to the waiting list, and a new date or time is told to everyone in it.
-- Run once in Supabase Dashboard > SQL Editor. Safe to run again. Undo: supabase/rollback/032_rollback.sql

begin;

-- ============ Invitations ============
alter table public.invites add column if not exists plan_month date;     -- the month the membership is for; null = the month of the first sign-in
alter table public.invites add column if not exists plan_entries int;    -- entries a month, for plan monthly_8; null = 8
alter table public.invites drop constraint if exists invites_plan_entries_check;
alter table public.invites add constraint invites_plan_entries_check check (plan_entries is null or plan_entries between 1 and 60);

-- Same as 031, except the month and the number of entries.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv public.invites; this_month date; first_day date;
begin
  select * into inv from public.invites where lower(email) = lower(new.email);
  if inv.email is null then
    raise exception 'not_invited';
  end if;
  insert into public.profiles (id, email, first_name, last_name, phone)
  values (new.id, new.email, inv.first_name, inv.last_name, inv.phone);
  if inv.plan is not null then
    this_month := date_trunc('month', now() at time zone 'Asia/Jerusalem')::date;
    -- a month that has already passed by the time she signs in becomes the current one
    first_day := greatest(coalesce(date_trunc('month', inv.plan_month)::date, this_month), this_month);
    insert into public.memberships (user_id, plan, entries_per_month, starts_on, ends_on, status)
    values (new.id, inv.plan, coalesce(inv.plan_entries, 8), first_day, (first_day + interval '1 month - 1 day')::date, 'active');
  end if;
  return new;
end $$;

-- ============ A class that was edited ============
create or replace function public.class_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status <> 'scheduled' or new.starts_at <= now() then return new; end if;
  if new.starts_at is distinct from old.starts_at then
    -- a reminder already sent for the old time must not stop the one for the new time
    delete from public.notifications where kind = 'reminder' and ref_id = new.id;
    insert into public.notifications (user_id, kind, ref_id, title, body, url)
    select b.user_id, 'class_changed', md5(new.id::text || ':' || extract(epoch from new.starts_at)::bigint)::uuid,
           'מועד האימון השתנה',
           public.class_label(new) || ' עבר ל־' || to_char(new.starts_at at time zone 'Asia/Jerusalem', 'DD.MM HH24:MI') || '.',
           '/schedule/' || new.id
    from public.bookings b
    where b.class_id = new.id and b.status in ('booked', 'offered', 'waitlist')
    on conflict do nothing;
  end if;
  if new.capacity > old.capacity then
    perform public.promote_waitlist(new.id);
  end if;
  return new;
end $$;
revoke execute on function public.class_changed() from public, anon, authenticated;

drop trigger if exists on_class_changed on public.classes;
create trigger on_class_changed after update of starts_at, capacity on public.classes
  for each row execute function public.class_changed();

commit;

select 'OK: invitations and class editing are ready' as result;
