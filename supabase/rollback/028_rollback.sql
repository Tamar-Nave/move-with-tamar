-- Undo for 028: the three registration functions as they were before. Data changed by 028 stays.

begin;

create or replace function public.book_class(p_class uuid) returns public.booking_status
language plpgsql security definer set search_path = public as $$
declare c public.classes; left_ int; st public.booking_status; plan_ public.plan_type;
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
    values (p_class, auth.uid(), st, st = 'booked' and left_ is not null);
  return st;
end $$;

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
  update public.bookings set status = 'booked', offer_expires_at = null, charged = (left_ is not null) where id = b.id;
end $$;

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
    values (p_class, p_user, 'booked',
            p_charge and public.entries_left(p_user, c.starts_at) is not null);
end $$;

commit;
