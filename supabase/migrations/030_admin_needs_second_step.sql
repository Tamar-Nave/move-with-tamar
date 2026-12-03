-- Move with Tamar: admin rights only after the second step.
-- Until now the app screens asked for the authenticator code, but the database did not: whoever got into the admin's
-- email could skip the screens and use the admin rights. From now on is_admin() is true only for a session that
-- passed the code (aal2). Also: only signed-in users can list the profile photos (the photos themselves still show).
-- Stops without changing anything if an admin has no verified authenticator.
-- Run once in Supabase Dashboard > SQL Editor. Safe to run again. Undo: supabase/rollback/030_rollback.sql

begin;

do $$
begin
  if exists (
    select 1 from public.profiles p
    where p.is_admin
      and not exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified')
  ) then
    raise exception 'לא בוצע שום שינוי: לחשבון ניהול אין אימות דו-שלבי מופעל. להפעיל אותו בפרופיל ולהריץ שוב.';
  end if;
end $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false)
     and coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;

drop policy if exists avatars_read on storage.objects;
create policy avatars_read on storage.objects for select to authenticated using (bucket_id = 'avatars');

commit;

-- lost_phone_ok = true: this SQL Editor is allowed to run 030_lost_phone.sql if it is ever needed
select 'OK: admin rights now need the second step' as result,
       coalesce(has_table_privilege(to_regclass('auth.mfa_factors'), 'delete')
                and has_table_privilege(to_regclass('auth.sessions'), 'delete'), false) as lost_phone_ok;
