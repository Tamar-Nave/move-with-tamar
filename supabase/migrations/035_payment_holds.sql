-- Move with Tamar: registration is paused for a member who has not paid by the 10th of the month.
-- The 8th: a warning to her. The 10th: the names to the admin. The 11th: her registration is paused.
-- Existing registrations stay. Marking her as paid opens registration again at once; so does a new month.
-- The automatic part is OFF until the admin turns it on; the admin can also pause by hand from the 11th.
-- Run once in Supabase Dashboard > SQL Editor. Safe to run again. Undo: supabase/rollback/035_rollback.sql

begin; -- all or nothing

-- ============ Tables ============
-- One row only: the switch and the three messages. <שם> and <חודש> are filled in when a message is sent.
create table if not exists public.payment_settings (
  id boolean primary key default true check (id),
  auto_on boolean not null default false,
  warn_text text not null default 'היי <שם>, תזכורת קטנה להסדיר את התשלום ל<חודש> עד ה־10. מה־11 ההרשמה לאימונים מושהית למי שלא הסדירה 🤍'
    check (length(trim(warn_text)) between 1 and 500),
  held_text text not null default 'היי <שם>, ההרשמה לאימונים מושהית עד להסדרת התשלום ל<חודש>. ההרשמות שכבר עשית נשמרות 🤍'
    check (length(trim(held_text)) between 1 and 500),
  open_text text not null default 'ההרשמה נפתחה מחדש 🤍'
    check (length(trim(open_text)) between 1 and 500)
);
insert into public.payment_settings (id) values (true) on conflict do nothing;
alter table public.payment_settings enable row level security;
drop policy if exists payment_settings_admin on public.payment_settings;
create policy payment_settings_admin on public.payment_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.payment_settings from anon, authenticated;
grant select, update on public.payment_settings to authenticated;

-- A pause belongs to one month, so it ends by itself on the 1st. Written only by the functions below.
create table if not exists public.registration_holds (
  user_id uuid not null references public.profiles(id) on delete cascade,
  year_month text not null,  -- 'YYYY-MM'
  created_at timestamptz not null default now(),
  primary key (user_id, year_month)
);
alter table public.registration_holds enable row level security;
drop policy if exists registration_holds_read on public.registration_holds;
create policy registration_holds_read on public.registration_holds for select to authenticated using (public.is_admin());
revoke all on public.registration_holds from anon, authenticated;
grant select on public.registration_holds to authenticated;

-- ============ Who ============
create or replace function public.registration_held(p_user uuid, p_now timestamptz default now()) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.registration_holds h
    where h.user_id = p_user and h.year_month = to_char(p_now at time zone 'Asia/Jerusalem', 'YYYY-MM')
      and not exists (select 1 from public.membership_payments mp where mp.user_id = h.user_id and mp.year_month = h.year_month));
$$;

-- An active membership today and no payment marked for this month. Not the admin, and not someone who joined
-- after the 10th of this month (her first month is settled with the admin).
create or replace function public.unpaid_members(p_now timestamptz) returns setof uuid
language sql stable security definer set search_path = public as $$
  select p.id
  from public.profiles p
  cross join (select (p_now at time zone 'Asia/Jerusalem')::date as today) t
  where not p.is_admin
    and exists (select 1 from public.memberships m
                where m.user_id = p.id and m.status = 'active' and t.today between m.starts_on and m.ends_on)
    and not exists (select 1 from public.membership_payments mp
                    where mp.user_id = p.id and mp.year_month = to_char(t.today, 'YYYY-MM'))
    and (p.created_at at time zone 'Asia/Jerusalem')::date < date_trunc('month', t.today)::date + 10;
$$;

create or replace function public.payment_text(p_template text, p_first_name text, p_now timestamptz) returns text
language sql immutable set search_path = public as $$
  select replace(replace(p_template, '<שם>', p_first_name), '<חודש>',
    (array['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'])
      [extract(month from p_now at time zone 'Asia/Jerusalem')::int]);
$$;

-- ============ Pausing ============
-- Pauses those of p_users who are unpaid, and tells each one once a month.
create or replace function public.hold_members(p_users uuid[], p_now timestamptz) returns int
language sql security definer set search_path = public as $$
  with held as (
    insert into public.registration_holds (user_id, year_month)
    select u, to_char(p_now at time zone 'Asia/Jerusalem', 'YYYY-MM')
    from public.unpaid_members(p_now) u where u = any (p_users)
    on conflict do nothing
    returning user_id, year_month
  ), told as (
    insert into public.notifications (user_id, kind, ref_id, title, body, url)
    select p.id, 'pay_held', md5('pay_held:' || p.id || ':' || h.year_month)::uuid,
           'ההרשמה לאימונים מושהית', public.payment_text(s.held_text, p.first_name, p_now), '/'
    from held h join public.profiles p on p.id = h.user_id cross join public.payment_settings s
    on conflict do nothing
  )
  select count(*)::int from held;
$$;

-- The automatic part, run by the once-a-minute job. Gets the moment as a value, so any day can be checked.
create or replace function public.queue_payment_holds(p_now timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare
  il timestamp := p_now at time zone 'Asia/Jerusalem';
  day_ int := extract(day from il);
  ym text := to_char(il, 'YYYY-MM');
  s public.payment_settings;
  names text;
begin
  select * into s from public.payment_settings;
  if not coalesce(s.auto_on, false) or day_ not in (8, 10, 11) or il::time < time '09:00' or il::time >= time '21:00' then
    return;
  end if;
  if day_ = 8 then
    insert into public.notifications (user_id, kind, ref_id, title, body, url)
    select p.id, 'pay_warn', md5('pay_warn:' || p.id || ':' || ym)::uuid,
           'תזכורת תשלום', public.payment_text(s.warn_text, p.first_name, p_now), '/'
    from public.unpaid_members(p_now) u join public.profiles p on p.id = u
    on conflict do nothing;
  elsif day_ = 10 then
    select string_agg(trim(p.first_name || ' ' || coalesce(p.last_name, '')), ', ' order by p.first_name) into names
    from public.unpaid_members(p_now) u join public.profiles p on p.id = u;
    if names is null then return; end if;
    insert into public.notifications (user_id, kind, ref_id, title, body, url)
    select p.id, 'pay_list', md5('pay_list:' || p.id || ':' || ym)::uuid, 'לפני השהיית ההרשמה',
           'מחר ב־09:00 תושהה ההרשמה ל: ' || names || '. מי ששילמה, סמני ״שולם״.', '/admin/members'
    from public.profiles p where p.is_admin
    on conflict do nothing;
  else
    -- on the 11th only: turning the switch on later in a month pauses nobody until the next one
    perform public.hold_members(array(select public.unpaid_members(p_now)), p_now);
  end if;
end $$;

-- By hand: the admin, from the 11th.
create or replace function public.admin_hold_registration(p_users uuid[]) returns int
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if extract(day from now() at time zone 'Asia/Jerusalem') < 11 then raise exception 'hold_too_early'; end if;
  return public.hold_members(p_users, now());
end $$;

-- The list the admin confirms, by the same rule the server applies, and who has no notifications turned on.
create or replace function public.admin_unpaid() returns table (user_id uuid, has_push boolean)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return query select u, exists (select 1 from public.push_subscriptions s where s.user_id = u)
    from public.unpaid_members(now()) u;
end $$;

-- What a member sees about herself: 'held', 'warning' (the 8th to the 10th) or nothing.
create or replace function public.payment_status_of(p_user uuid, p_now timestamptz) returns jsonb
language sql stable security definer set search_path = public as $$
  select case
    when public.registration_held(p.id, p_now) then jsonb_build_object(
      'state', 'held', 'title', 'ההרשמה לאימונים מושהית', 'body', public.payment_text(s.held_text, p.first_name, p_now))
    when s.auto_on and extract(day from p_now at time zone 'Asia/Jerusalem') between 8 and 10
         and p.id in (select public.unpaid_members(p_now)) then jsonb_build_object(
      'state', 'warning', 'title', 'תזכורת תשלום', 'body', public.payment_text(s.warn_text, p.first_name, p_now))
  end
  from public.profiles p cross join public.payment_settings s where p.id = p_user;
$$;

create or replace function public.my_payment_status() returns jsonb
language sql stable security definer set search_path = public as $$
  select public.payment_status_of(auth.uid(), now());
$$;

-- ============ Opening again ============
create or replace function public.payment_marked() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  delete from public.registration_holds where user_id = new.user_id and year_month = new.year_month;
  if not found then return new; end if;
  insert into public.notifications (user_id, kind, ref_id, title, body, url)
  select p.id, 'pay_open', md5('pay_open:' || p.id || ':' || new.year_month)::uuid,
         'ההרשמה לאימונים', public.payment_text(s.open_text, p.first_name, now()), '/schedule'
  from public.profiles p cross join public.payment_settings s where p.id = new.user_id
  on conflict do nothing;
  -- a place that freed up while she was skipped is offered now
  for r in select b.class_id from public.bookings b join public.classes c on c.id = b.class_id
           where b.user_id = new.user_id and b.status = 'waitlist' and c.status = 'scheduled' and c.starts_at > now() loop
    perform public.promote_waitlist(r.class_id);
  end loop;
  return new;
end $$;
drop trigger if exists on_payment_marked on public.membership_payments;
create trigger on_payment_marked after insert on public.membership_payments
  for each row execute function public.payment_marked();

-- ============ Where the pause counts ============
-- Same as 029, except the line with registration_held. She keeps her place in the list.
create or replace function public.promote_waitlist(p_class uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.classes; nxt public.bookings;
begin
  select * into c from public.classes where id = p_class for update;
  if c.status <> 'scheduled' or c.starts_at <= now() then return; end if;
  while public.spots_taken(p_class) < c.capacity loop
    select * into nxt from public.bookings
      where class_id = p_class and status = 'waitlist'
        and public.has_active_membership(user_id, c.starts_at)
        and coalesce(public.entries_left(user_id, c.starts_at), 1) > 0
        and not public.registration_held(user_id)
      order by created_at limit 1;
    exit when nxt.id is null;
    update public.bookings
      set status = 'offered', offer_expires_at = now() + make_interval(mins => c.waitlist_confirm_minutes)
      where id = nxt.id;
  end loop;
end $$;

-- Same as 029, except the line with registration_held.
create or replace function public.book_class(p_class uuid) returns public.booking_status
language plpgsql security definer set search_path = public as $$
declare c public.classes; left_ int; st public.booking_status;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0)); -- one at a time for this member
  select * into c from public.classes where id = p_class for update;
  if c.id is null or c.status <> 'scheduled' then raise exception 'class_unavailable'; end if;
  if c.starts_at <= now() then raise exception 'class_started'; end if;
  if c.registration_opens_at > now() then raise exception 'registration_not_open'; end if;
  if public.registration_held(auth.uid()) then raise exception 'registration_paused'; end if;
  if not public.has_active_membership(auth.uid(), c.starts_at) then raise exception 'no_active_membership'; end if;
  if exists (select 1 from public.bookings where class_id = p_class and user_id = auth.uid() and status <> 'cancelled')
    then raise exception 'already_registered'; end if;

  left_ := public.entries_left(auth.uid(), c.starts_at);
  if left_ is not null and left_ <= 0 then raise exception 'no_entries_left'; end if;

  st := case when public.spots_taken(p_class) < c.capacity then 'booked' else 'waitlist' end;
  insert into public.bookings (class_id, user_id, status, charged)
    values (p_class, auth.uid(), st, st = 'booked');
  return st;
end $$;

-- Same as 029, except the line with registration_held.
create or replace function public.confirm_offer(p_booking uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b public.bookings; c public.classes; left_ int;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0)); -- one at a time for this member
  select * into b from public.bookings where id = p_booking and user_id = auth.uid() for update;
  if b.id is null or b.status <> 'offered' or b.offer_expires_at < now() then raise exception 'offer_expired'; end if;
  select * into c from public.classes where id = b.class_id;
  if public.registration_held(auth.uid()) then raise exception 'registration_paused'; end if;
  if not public.has_active_membership(auth.uid(), c.starts_at) then raise exception 'no_active_membership'; end if;
  left_ := public.entries_left(auth.uid(), c.starts_at);
  if left_ is not null and left_ <= 0 then raise exception 'no_entries_left'; end if;
  update public.bookings set status = 'booked', offer_expires_at = null, charged = true where id = b.id;
end $$;

-- Same as 024, except the line with registration_held.
create or replace function public.queue_registration_open() returns void
language sql security definer set search_path = public as $$
  with opened as (
    select date_trunc('minute', c.registration_opens_at) as opened_at
    from public.classes c
    where c.status = 'scheduled' and c.starts_at > now()
      and c.registration_opens_at <= now()
      and c.registration_opens_at > now() - interval '15 minutes'
      and c.registration_opens_at > c.created_at + interval '1 minute'
    group by 1
  )
  insert into public.notifications (user_id, kind, ref_id, title, body, url)
  select p.id, 'registration_open',
         md5('registration_open:' || extract(epoch from o.opened_at)::bigint)::uuid,
         'ההרשמה נפתחה!', 'אפשר להירשם עכשיו לאימונים.', '/schedule'
  from opened o cross join public.profiles p
  where p.is_admin or (not public.registration_held(p.id) and exists (
    select 1 from public.memberships m
    where m.user_id = p.id and m.status = 'active'
      and m.ends_on >= (now() at time zone 'Asia/Jerusalem')::date))
  on conflict do nothing;
$$;

create or replace function public.queue_due_notifications() returns void
language sql security definer set search_path = public as $$
  select public.queue_class_reminders(now());
  select public.queue_birthdays(now());
  select public.queue_payment_holds(now());
$$;

-- ============ Who may call what ============
revoke execute on function
  public.registration_held(uuid, timestamptz), public.unpaid_members(timestamptz), public.payment_text(text, text, timestamptz),
  public.hold_members(uuid[], timestamptz), public.queue_payment_holds(timestamptz), public.payment_status_of(uuid, timestamptz),
  public.payment_marked(), public.promote_waitlist(uuid), public.queue_registration_open(), public.queue_due_notifications()
  from public, anon, authenticated;
revoke execute on function public.admin_hold_registration(uuid[]), public.admin_unpaid(), public.my_payment_status() from public, anon;
grant execute on function public.admin_hold_registration(uuid[]), public.admin_unpaid(), public.my_payment_status() to authenticated;

commit;

select 'OK: pausing registration for unpaid members is ready (automatic part is off)' as result;
