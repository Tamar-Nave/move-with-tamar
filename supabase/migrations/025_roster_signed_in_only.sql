-- Move with Tamar: the class roster (names and photos of who is registered) is for signed-in members only.
-- 013 dropped and re-created class_roster, and a new function is open to everyone until that is revoked.
-- Run once in Supabase Dashboard > SQL Editor. Safe to run again.

revoke execute on function public.class_roster(uuid) from public, anon;
grant execute on function public.class_roster(uuid) to authenticated;
