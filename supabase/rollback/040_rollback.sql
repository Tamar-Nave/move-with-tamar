-- Undo 040: members can no longer be deleted from the app. Members already deleted stay deleted.

begin;

drop function if exists public.admin_delete_member(uuid);
drop policy if exists avatars_delete_admin on storage.objects;

commit;
