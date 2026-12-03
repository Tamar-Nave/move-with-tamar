-- Move with Tamar: every registration takes an entry. Only the admin's "בלי חיוב" does not.
-- Until now a registration was marked as counted only if, at that moment, an 8-entry membership covered the class.
-- So registrations made on an unlimited plan stayed free after a switch to 8 entries, and a manual registration to a
-- class dated before the membership started was silently free. Now bookings.charged means "this registration takes an
-- entry", whatever the plan is. (An unlimited plan has no limit, so nothing changes for it.)
-- Run once in Supabase Dashboard > SQL Editor. Safe to run again.
-- To undo: supabase/rollback/028_rollback.sql

begin; -- all or nothing

-- Same as 001, except the last value.
create or replace function public.book_class(p_class uuid) returns public.booking_status
language plpgsql security definer set search_path = public as $$
declare c public.classes; left_ int; st public.booking_status;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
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

-- Same as 026, except "charged".
create or replace function public.confirm_offer(p_booking uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b public.bookings; c public.classes; left_ int;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into b from public.bookings where id = p_booking and user_id = auth.uid() for update;
  if b.id is null or b.status <> 'offered' or b.offer_expires_at < now() then raise exception 'offer_expired'; end if;
  select * into c from public.classes where id = b.class_id;
  if not public.has_active_membership(auth.uid(), c.starts_at) then raise exception 'no_active_membership'; end if;
  left_ := public.entries_left(auth.uid(), c.starts_at);
  if left_ is not null and left_ <= 0 then raise exception 'no_entries_left'; end if;
  update public.bookings set status = 'booked', offer_expires_at = null, charged = true where id = b.id;
end $$;

-- Same as 023, except "charged": what the admin chose. "והוספת כניסה" with no membership to add the entry to
-- takes nothing, so she still loses nothing by it.
create or replace function public.admin_book(p_class uuid, p_user uuid, p_charge boolean, p_add_entry boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare c public.classes; m_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into c from public.classes where id = p_class for update;
  if p_add_entry then
    select id into m_id from public.memberships
      where user_id = p_user and status = 'active'
        and (c.starts_at at time zone 'Asia/Jerusalem')::date between starts_on and ends_on
      order by created_at desc limit 1;
    if m_id is not null then perform public.admin_add_entry(m_id, c.starts_at); end if;
  end if;
  insert into public.bookings (class_id, user_id, status, charged)
    values (p_class, p_user, 'booked', p_charge and not (p_add_entry and m_id is null));
end $$;

-- Upcoming classes: registrations members made themselves while on an unlimited plan now count too.
-- (Registrations the admin added are left as they are: some may be "בלי חיוב" on purpose.)
update public.bookings b set charged = true
from public.classes c
where c.id = b.class_id and c.starts_at > now() and c.status = 'scheduled'
  and b.status = 'booked' and not b.charged
  and exists (select 1 from public.admin_audit_log a
              where a.row_id = b.id and a.op = 'INSERT' and a.actor = b.user_id);

commit;
