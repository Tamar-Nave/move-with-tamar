-- Used only when restoring a backup into a NEW project (see RESTORE.md), after all the migrations have run.
-- It empties the public tables (the migrations seed some rows) so the backed-up rows can be loaded as they were.
-- NEVER run this on the live project.
do $$
declare names text;
begin
  select string_agg(format('public.%I', tablename), ', ') into names from pg_tables where schemaname = 'public';
  if exists (select 1 from auth.users) then
    raise exception 'this project already has users: restore-empty.sql is only for a new, empty project';
  end if;
  execute 'truncate table ' || names || ' restart identity cascade';
end $$;
