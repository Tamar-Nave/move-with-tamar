-- Move with Tamar: (1) members approve the studio terms and the privacy policy, and the admin sees who did.
-- (2) A date of birth and a parent's approval for members under 18, seen by the admin only.
-- (3) Deleting a member works also after she booked or cancelled, and removes her invitation too.
-- (4) A Saturday class is reminded on Friday morning. (5) A birthday greeting. (6) A welcome to a new member.
-- (7) The contact details in the privacy policy come from the owner's own profile, so they are not in the code.
-- Run once in Supabase Dashboard > SQL Editor. Safe to run again. Undo: supabase/rollback/033_rollback.sql

begin;

-- ============ Approval of the terms and the privacy policy ============
-- One row per member and version of the text. Written only by accept_terms(), so the date cannot be chosen.
create table if not exists public.terms_acceptances (
  user_id uuid not null references public.profiles(id) on delete cascade,
  version int not null check (version between 1 and 1000),
  accepted_at timestamptz not null default now(),
  primary key (user_id, version)
);
alter table public.terms_acceptances enable row level security;
drop policy if exists terms_acceptances_read on public.terms_acceptances;
create policy terms_acceptances_read on public.terms_acceptances for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
revoke all on public.terms_acceptances from anon, authenticated;
grant select on public.terms_acceptances to authenticated;

create or replace function public.accept_terms(p_version int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  insert into public.terms_acceptances (user_id, version) values (auth.uid(), p_version)
  on conflict do nothing;
end $$;
revoke execute on function public.accept_terms(int) from public, anon;
grant execute on function public.accept_terms(int) to authenticated;

-- ============ Date of birth and parent approval ============
-- A table of its own on purpose: members may edit their own profile row, so these must not be stored there.
create table if not exists public.member_private (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  birth_date date check (birth_date > date '1900-01-01'),
  parent_approved_on date
);
alter table public.member_private enable row level security;
drop policy if exists member_private_admin on public.member_private;
create policy member_private_admin on public.member_private for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.member_private from anon, authenticated;
grant select, insert, update, delete on public.member_private to authenticated;

-- The same two details before her first sign-in. invites is already for the admin only.
alter table public.invites add column if not exists birth_date date;
alter table public.invites add column if not exists parent_approved_on date;
alter table public.invites drop constraint if exists invites_birth_date_check;
alter table public.invites add constraint invites_birth_date_check check (birth_date > date '1900-01-01');

-- Same as 032, and the two details move to member_private.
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
  if inv.birth_date is not null or inv.parent_approved_on is not null then
    insert into public.member_private (user_id, birth_date, parent_approved_on)
    values (new.id, inv.birth_date, inv.parent_approved_on);
    update public.invites set birth_date = null, parent_approved_on = null where email = inv.email;
  end if;
  if inv.plan is not null then
    this_month := date_trunc('month', now() at time zone 'Asia/Jerusalem')::date;
    -- a month that has already passed by the time she signs in becomes the current one
    first_day := greatest(coalesce(date_trunc('month', inv.plan_month)::date, this_month), this_month);
    insert into public.memberships (user_id, plan, entries_per_month, starts_on, ends_on, status)
    values (new.id, inv.plan, coalesce(inv.plan_entries, 8), first_day, (first_day + interval '1 month - 1 day')::date, 'active');
  end if;
  return new;
end $$;

-- ============ Deleting a member ============
-- These three columns only say who did something. They must not stop that person from being deleted.
alter table public.admin_audit_log drop constraint if exists admin_audit_log_actor_fkey;
alter table public.admin_audit_log add constraint admin_audit_log_actor_fkey
  foreign key (actor) references public.profiles(id) on delete set null;
alter table public.bookings drop constraint if exists bookings_cancelled_by_fkey;
alter table public.bookings add constraint bookings_cancelled_by_fkey
  foreign key (cancelled_by) references public.profiles(id) on delete set null;
alter table public.membership_payments drop constraint if exists membership_payments_marked_by_fkey;
alter table public.membership_payments add constraint membership_payments_marked_by_fkey
  foreign key (marked_by) references public.profiles(id) on delete set null;

-- Her invitation holds her name and email, and would let her sign in again.
create or replace function public.forget_invite() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.invites where lower(email) = lower(old.email);
  return old;
end $$;
revoke execute on function public.forget_invite() from public, anon, authenticated;
drop trigger if exists on_profile_deleted on public.profiles;
create trigger on_profile_deleted after delete on public.profiles
  for each row execute function public.forget_invite();

-- ============ Class reminders ============
-- The two jobs below get the moment they run as a value, so that any day can be checked.
create or replace function public.queue_class_reminders(p_now timestamptz) returns void
language sql security definer set search_path = public as $$
  -- as in 017, for Sunday to Friday
  insert into public.notifications (user_id, kind, ref_id, title, body, url)
  select b.user_id, 'reminder', c.id, 'תזכורת לאימון',
         public.class_label(c) || ' מתחיל ב־' || to_char(c.starts_at at time zone 'Asia/Jerusalem', 'HH24:MI')
           || coalesce(' (' || public.class_reminder_note(c) || ')', ''),
         '/schedule/' || c.id
  from public.bookings b
  join public.classes c on c.id = b.class_id
  where b.status = 'booked' and c.status = 'scheduled' and c.starts_at > p_now
    and p_now >= c.starts_at - make_interval(mins => c.reminder_minutes_before)
    and extract(dow from c.starts_at at time zone 'Asia/Jerusalem') <> 6
  on conflict do nothing;

  -- A Saturday class gets one reminder instead: on Friday between 09:00 and 15:00, before Shabbat.
  insert into public.notifications (user_id, kind, ref_id, title, body, url)
  select b.user_id, 'reminder', c.id, 'תזכורת לאימון',
         public.class_label(c) || ' מחר (' || case when extract(hour from t.class_at) >= 17 then 'מוצ״ש' else 'שבת' end || ') ב־'
           || to_char(t.class_at, 'HH24:MI')
           || coalesce(' (' || public.class_reminder_note(c) || ')', '') || '.'
           || case when t.cancel_until <= p_now then ''
                   else ' אפשר לבטל עד ' || case when (t.cancel_until at time zone 'Asia/Jerusalem')::date = t.class_at::date then 'מחר ב־' else '' end
                     || to_char(t.cancel_until at time zone 'Asia/Jerusalem', 'HH24:MI') || '.' end,
         '/schedule/' || c.id
  from public.bookings b
  join public.classes c on c.id = b.class_id
  cross join lateral (select c.starts_at at time zone 'Asia/Jerusalem' as class_at,
                             c.starts_at - make_interval(hours => c.cancel_hours_before) as cancel_until) t
  where b.status = 'booked' and c.status = 'scheduled' and c.starts_at > p_now
    and extract(dow from t.class_at) = 6
    and (p_now at time zone 'Asia/Jerusalem')::date = t.class_at::date - 1
    and (p_now at time zone 'Asia/Jerusalem')::time >= time '09:00'
    and (p_now at time zone 'Asia/Jerusalem')::time < time '15:00'
  on conflict do nothing;
$$;
revoke execute on function public.queue_class_reminders(timestamptz) from public, anon, authenticated;

-- ============ Birthdays ============
-- From 09:00 on the day, to a member with an active membership. Born on 29 February: on the 28th in other years.
create or replace function public.queue_birthdays(p_now timestamptz) returns void
language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, kind, ref_id, title, body, url)
  select p.id, 'birthday', md5(p.id::text || ':' || extract(year from t.today)::text)::uuid,
         'מזל טוב, ' || p.first_name || '! 🎂',
         'שתהיה לך שנה של בריאות, כוח ושמחה, באימונים ומחוצה להם. באהבה מהסטודיו 🤍',
         '/'
  from (select (p_now at time zone 'Asia/Jerusalem')::date as today, (p_now at time zone 'Asia/Jerusalem')::time as clock) t
  join public.member_private x on x.birth_date is not null
  join public.profiles p on p.id = x.user_id and not p.is_admin
  where t.clock >= time '09:00' and t.clock < time '21:00'
    and (to_char(x.birth_date, 'MM-DD') = to_char(t.today, 'MM-DD')
      or (to_char(x.birth_date, 'MM-DD') = '02-29' and to_char(t.today, 'MM-DD') = '02-28' and extract(day from t.today + 1) = 1))
    and public.has_active_membership(p.id, p_now)
  on conflict do nothing;
$$;
revoke execute on function public.queue_birthdays(timestamptz) from public, anon, authenticated;

create or replace function public.queue_due_notifications() returns void
language sql security definer set search_path = public as $$
  select public.queue_class_reminders(now());
  select public.queue_birthdays(now());
$$;

-- ============ Welcome ============
-- Sent when a new member turns notifications on (before that her phone cannot receive anything). Once.
-- Same as 003, except the welcome. Members who joined before 1.12.2026 don't get it.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
    values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth;
  insert into public.notifications (user_id, kind, ref_id, title, body, url)
  select p.id, 'welcome', p.id, 'ברוכה הבאה, ' || p.first_name || ' 🤍',
         'כיף שהצטרפת! כאן תוכלי להירשם לאימונים, לעקוב אחרי ההתקדמות ורצף האימונים שלך, ולקחת השראה מהמתכונים.',
         '/'
  from public.profiles p
  where p.id = auth.uid() and not p.is_admin and p.created_at >= timestamptz '2026-12-01 00:00+02'
  on conflict do nothing;
end $$;

-- ============ Contact details for the privacy policy ============
create or replace function public.studio_contact() returns text
language sql stable security definer set search_path = public as $$
  select concat_ws(' או ', nullif(trim(phone), ''), email) from public.profiles where is_admin order by created_at limit 1;
$$;
revoke execute on function public.studio_contact() from public, anon;
grant execute on function public.studio_contact() to authenticated;

commit;

select 'OK: approvals, parent approval, reminders and greetings are ready' as result,
       public.studio_contact() as contact_in_the_privacy_policy;
