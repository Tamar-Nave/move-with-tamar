-- Undo for 026: the waiting list as it was before (001 and 015).

begin;

create or replace function public.promote_waitlist(p_class uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.classes; nxt public.bookings;
begin
  select * into c from public.classes where id = p_class for update;
  if c.status <> 'scheduled' or c.starts_at <= now() then return; end if;
  while public.spots_taken(p_class) < c.capacity loop
    select * into nxt from public.bookings
      where class_id = p_class and status = 'waitlist' order by created_at limit 1;
    exit when nxt.id is null;
    update public.bookings
      set status = 'offered', offer_expires_at = now() + make_interval(mins => c.waitlist_confirm_minutes)
      where id = nxt.id;
  end loop;
end $$;

create or replace function public.confirm_offer(p_booking uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b public.bookings; c public.classes; left_ int;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into b from public.bookings where id = p_booking and user_id = auth.uid() for update;
  if b.id is null or b.status <> 'offered' or b.offer_expires_at < now() then raise exception 'offer_expired'; end if;
  select * into c from public.classes where id = b.class_id;
  left_ := public.entries_left(auth.uid(), c.starts_at);
  if left_ is not null and left_ <= 0 then raise exception 'no_entries_left'; end if;
  update public.bookings set status = 'booked', offer_expires_at = null, charged = (left_ is not null) where id = b.id;
end $$;

commit;
