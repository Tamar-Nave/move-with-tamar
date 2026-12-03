-- Move with Tamar: (1) the owner edits the terms and the privacy policy in the app; every version is kept.
-- (2) A member sees and updates her own details (name, phone, date of birth); the owner is told when a date of birth changed.
-- Run once in Supabase Dashboard > SQL Editor. Safe to run again. Undo: supabase/rollback/034_rollback.sql
-- The app works before and after this: without it the texts come from the app itself, as version 1.

begin;

-- ============ Texts ============
-- No row at all = the texts inside the app, version 1 (what members have approved so far).
-- "Small fix" rewrites the latest row. "Needs approval again" adds a row with the next number, and the old one stays.
create table if not exists public.legal_versions (
  version int primary key check (version between 1 and 1000),
  terms jsonb not null,       -- [{ "title": "...", "items": ["...", "..."] }, ...]
  privacy jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
alter table public.legal_versions enable row level security;
drop policy if exists legal_versions_read on public.legal_versions;
create policy legal_versions_read on public.legal_versions for select to authenticated using (true);
revoke all on public.legal_versions from anon, authenticated;
grant select on public.legal_versions to authenticated;

-- Checks the shape of one text: a list of sections, each with a title and a list of lines.
create or replace function public.legal_sections_ok(p jsonb) returns boolean
language plpgsql immutable as $$
declare s jsonb; i jsonb;
begin
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) not between 1 and 40 then return false; end if;
  for s in select * from jsonb_array_elements(p) loop
    if jsonb_typeof(s) is distinct from 'object' or jsonb_typeof(s->'title') is distinct from 'string' or length(s->>'title') not between 1 and 120 then return false; end if;
    if jsonb_typeof(s->'items') is distinct from 'array' or jsonb_array_length(s->'items') not between 1 and 60 then return false; end if;
    for i in select * from jsonb_array_elements(s->'items') loop
      if jsonb_typeof(i) is distinct from 'string' or length(i #>> '{}') not between 1 and 2000 then return false; end if;
    end loop;
  end loop;
  return true;
end $$;
revoke execute on function public.legal_sections_ok(jsonb) from public, anon, authenticated;

-- The owner only (and with the second login step, like everything of hers). Returns the version now in force.
create or replace function public.save_legal_texts(p_terms jsonb, p_privacy jsonb, p_new_version boolean) returns int
language plpgsql security definer set search_path = public as $$
declare cur int; v int;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if not public.legal_sections_ok(p_terms) or not public.legal_sections_ok(p_privacy) then raise exception 'invalid_text'; end if;
  select max(version) into cur from public.legal_versions;
  if cur is null then
    v := case when p_new_version then 2 else 1 end;   -- the texts of the app itself were version 1
    insert into public.legal_versions (version, terms, privacy, updated_by) values (v, p_terms, p_privacy, auth.uid());
  elsif p_new_version then
    v := cur + 1;
    if v > 1000 then raise exception 'too_many_versions'; end if;
    insert into public.legal_versions (version, terms, privacy, updated_by) values (v, p_terms, p_privacy, auth.uid());
  else
    v := cur;
    update public.legal_versions set terms = p_terms, privacy = p_privacy, updated_at = now(), updated_by = auth.uid() where version = cur;
  end if;
  return v;
end $$;
revoke execute on function public.save_legal_texts(jsonb, jsonb, boolean) from public, anon;
grant execute on function public.save_legal_texts(jsonb, jsonb, boolean) to authenticated;

-- ============ A member's own details ============
alter table public.member_private add column if not exists birth_changed_at timestamptz;   -- set when a member changes her date of birth; the owner clears it

-- She reads her own row. Writing stays with the owner, and with the function below.
drop policy if exists member_private_read_own on public.member_private;
create policy member_private_read_own on public.member_private for select to authenticated using (user_id = auth.uid());

-- Name, phone and date of birth, checked here. It never touches the parent's approval.
create or replace function public.update_my_details(p_first text, p_last text, p_phone text, p_birth date) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); f text := trim(coalesce(p_first, '')); l text := nullif(trim(coalesce(p_last, '')), ''); ph text := nullif(trim(coalesce(p_phone, '')), ''); old date;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if f = '' or length(f) > 40 or length(coalesce(l, '')) > 40 then raise exception 'invalid_name'; end if;
  if ph is not null and (length(ph) > 20 or ph !~ '^[0-9+() -]+$') then raise exception 'invalid_phone'; end if;
  if p_birth is not null and (p_birth <= date '1920-01-01' or p_birth > (now() at time zone 'Asia/Jerusalem')::date) then raise exception 'invalid_birth'; end if;

  update public.profiles set first_name = f, last_name = l, phone = ph where id = uid;

  select birth_date into old from public.member_private where user_id = uid;
  if old is distinct from p_birth then
    insert into public.member_private (user_id, birth_date, birth_changed_at) values (uid, p_birth, now())
    on conflict (user_id) do update set birth_date = excluded.birth_date, birth_changed_at = now();
  end if;
end $$;
revoke execute on function public.update_my_details(text, text, text, date) from public, anon;
grant execute on function public.update_my_details(text, text, text, date) to authenticated;

commit;

select 'OK: editing the texts and personal details are ready' as result;
