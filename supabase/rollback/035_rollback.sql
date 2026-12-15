-- Undo 035: nobody's registration is paused and nothing is sent about it. The two new tables stay with what they hold.

begin;

drop trigger if exists on_payment_marked on public.membership_payments;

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
      order by created_at limit 1;
    exit when nxt.id is null;
    update public.bookings
      set status = 'offered', offer_expires_at = now() + make_interval(mins => c.waitlist_confirm_minutes)
      where id = nxt.id;
  end loop;
end $$;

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

create or replace function public.confirm_offer(p_booking uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b public.bookings; c public.classes; left_ int;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0)); -- one at a time for this member
  select * into b from public.bookings where id = p_booking and user_id = auth.uid() for update;
  if b.id is null or b.status <> 'offered' or b.offer_expires_at < now() then raise exception 'offer_expired'; end if;
  select * into c from public.classes where id = b.class_id;
  if not public.has_active_membership(auth.uid(), c.starts_at) then raise exception 'no_active_membership'; end if;
  left_ := public.entries_left(auth.uid(), c.starts_at);
  if left_ is not null and left_ <= 0 then raise exception 'no_entries_left'; end if;
  update public.bookings set status = 'booked', offer_expires_at = null, charged = true where id = b.id;
end $$;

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
  where p.is_admin or exists (
    select 1 from public.memberships m
    where m.user_id = p.id and m.status = 'active'
      and m.ends_on >= (now() at time zone 'Asia/Jerusalem')::date)
  on conflict do nothing;
$$;

create or replace function public.queue_due_notifications() returns void
language sql security definer set search_path = public as $$
  select public.queue_class_reminders(now());
  select public.queue_birthdays(now());
$$;

drop function if exists public.payment_marked();
drop function if exists public.my_payment_status();
drop function if exists public.payment_status_of(uuid, timestamptz);
drop function if exists public.admin_unpaid();
drop function if exists public.admin_hold_registration(uuid[]);
drop function if exists public.queue_payment_holds(timestamptz);
drop function if exists public.hold_members(uuid[], timestamptz);
drop function if exists public.payment_text(text, text, timestamptz);
drop function if exists public.unpaid_members(timestamptz);
drop function if exists public.registration_held(uuid, timestamptz);

commit;
