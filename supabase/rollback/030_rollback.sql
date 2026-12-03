-- Undo for 030: admin rights no longer need the second step (as in 001), and the photo list is as in 011.
-- Use it if the admin screens stop working after 030. For a lost phone use 030_lost_phone.sql instead.

begin;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;

drop policy if exists avatars_read on storage.objects;
create policy avatars_read on storage.objects for select using (bucket_id = 'avatars');

commit;

select 'OK: 030 undone' as result;
