-- The admin lost or replaced the phone with the authenticator app.
-- The app asks for a code as long as an authenticator is registered, so undoing 030 is not enough: this removes
-- the admin's authenticator and signs all the admin's devices out. Members are not affected, no data is deleted.
-- Right after running it: sign in, Profile > two-step verification > turn on. Until then there are no admin rights,
-- and whoever holds the email could register an authenticator, so don't leave it for later.
-- Run in Supabase Dashboard > SQL Editor.

begin;

delete from auth.mfa_factors where user_id in (select id from public.profiles where is_admin);
delete from auth.sessions where user_id in (select id from public.profiles where is_admin);

commit;

select 'OK: sign in and turn two-step verification on now' as result;
