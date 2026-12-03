-- Undo 033: reminders as in 017 (Saturday too), no birthday greeting and no welcome, no approval of the
-- terms is recorded, a first sign-in works as in 032, and deleting a profile keeps its invitation. The new tables and columns stay with what they hold (the app reads them).
-- The three "on delete set null" links also stay: they only make deleting a member possible.

begin;

drop trigger if exists on_profile_deleted on public.profiles;
drop function if exists public.forget_invite();
drop function if exists public.accept_terms(int);
drop function if exists public.studio_contact();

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

create or replace function public.queue_due_notifications() returns void
language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, kind, ref_id, title, body, url)
  select b.user_id, 'reminder', c.id, 'תזכורת לאימון',
         public.class_label(c) || ' מתחיל ב־' || to_char(c.starts_at at time zone 'Asia/Jerusalem', 'HH24:MI')
           || coalesce(' (' || public.class_reminder_note(c) || ')', ''),
         '/schedule/' || c.id
  from public.bookings b
  join public.classes c on c.id = b.class_id
  where b.status = 'booked' and c.status = 'scheduled' and c.starts_at > now()
    and now() >= c.starts_at - make_interval(mins => c.reminder_minutes_before)
  on conflict do nothing;
$$;
drop function if exists public.queue_class_reminders(timestamptz);
drop function if exists public.queue_birthdays(timestamptz);

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
    values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth;
end $$;

commit;
