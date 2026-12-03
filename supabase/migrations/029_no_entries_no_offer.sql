-- Move with Tamar: nobody gets more than her entries, including through the waiting list.
-- Confirming a freed place already refused a member with no entries left, but she was still offered it (and the
-- place waited for her until the offer ran out).
-- 1) A freed place is offered only to someone who still has an entry for that month. Others keep their place in the
--    list, and are offered again once they have an entry (for example after cancelling another class).
-- 2) A member's own registrations and confirmations now run one at a time, so two taps in the same second cannot
--    both use the last entry.
-- Run once in Supabase Dashboard > SQL Editor, after 028. Safe to run again.
-- To undo: supabase/rollback/029_rollback.sql

begin; -- all or nothing

-- Same as 026, plus the entries condition (no limit = unlimited).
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

-- Same as 028, plus the per-member lock.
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

-- Same as 028, plus the per-member lock.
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

commit;
