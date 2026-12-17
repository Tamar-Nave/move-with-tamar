-- Move with Tamar: the owner can delete a member from the app, with all her data.
-- Run once in Supabase Dashboard > SQL Editor. Safe to run again. Undo: supabase/rollback/040_rollback.sql

begin; -- all or nothing

-- Deletes her account. Everything that belongs to her goes with it (memberships, registrations, payments, medals,
-- approvals, reviews, invitation). A place she held in a coming class is offered to the waiting list.
-- The owner only, and never an owner's account. Her photo file is removed by the app.
create or replace function public.admin_delete_member(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  freed uuid[];
  one uuid;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_user = auth.uid() or exists (select 1 from public.profiles where id = p_user and is_admin)
    then raise exception 'cannot_delete_owner'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'member_not_found'; end if;

  select coalesce(array_agg(distinct b.class_id), '{}') into freed
    from public.bookings b join public.classes c on c.id = b.class_id
    where b.user_id = p_user and b.status in ('booked', 'offered') and c.status = 'scheduled' and c.starts_at > now();

  delete from auth.users where id = p_user;

  foreach one in array freed loop
    perform public.promote_waitlist(one);
  end loop;
end $$;

revoke execute on function public.admin_delete_member(uuid) from public, anon;
grant execute on function public.admin_delete_member(uuid) to authenticated;

-- Her photo file.
drop policy if exists avatars_delete_admin on storage.objects;
create policy avatars_delete_admin on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and public.is_admin());

commit;

select 'OK: deleting a member is ready' as result;
