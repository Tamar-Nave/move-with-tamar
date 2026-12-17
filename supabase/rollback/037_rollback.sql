-- Undo 037: the app hides the medals. The table stays with the medals already earned.

begin;

drop function if exists public.my_medals();
drop function if exists public.mark_medals_seen(date[]);

commit;
