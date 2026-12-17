-- Move with Tamar: the owner sees the medals of her members. The awarding moves into one inner function, so a
-- member who has not opened the app gets her medals counted too. Needs 037.
-- Run once in Supabase Dashboard > SQL Editor. Safe to run again. Undo: supabase/rollback/038_rollback.sql

begin; -- all or nothing

-- Adds the medals one person has earned (same rules as before). Only the two functions below call it.
create or replace function public.award_medals(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  this_month date := date_trunc('month', now() at time zone 'Asia/Jerusalem')::date;
  m date;
  card record;
  need int;
  got int;
  reached timestamptz;
begin
  for m in select g::date from generate_series(date '2026-12-01', this_month, interval '1 month') g loop
    -- the card of that month: the newest one still in force, else the newest one that covered it
    select s.plan, s.entries_per_month into card from public.memberships s
      where s.user_id = p_user and s.starts_on < (m + interval '1 month')::date and s.ends_on >= m
      order by (s.status <> 'ended') desc, s.created_at desc limit 1;
    if not found then continue; end if;
    need := case when card.plan = 'unlimited' then 12 else card.entries_per_month end;
    select count(*)::int, (array_agg(c.starts_at order by c.starts_at))[greatest(need, 1)] into got, reached
      from public.bookings b join public.classes c on c.id = b.class_id
      where b.user_id = p_user and b.attended is true and c.status <> 'cancelled'
        and date_trunc('month', c.starts_at at time zone 'Asia/Jerusalem')::date = m;
    if need > 0 and got >= need then
      insert into public.member_medals as x (user_id, month, plan, goal, completed, earned_at)
      values (p_user, m, card.plan, need, got, reached)
      on conflict (user_id, month) do update set completed = greatest(excluded.completed, x.completed);
    else
      delete from public.member_medals x where x.user_id = p_user and x.month = m and x.seen_at is null;
    end if;
  end loop;
end $$;

create or replace function public.my_medals()
returns table (month date, earned_at timestamptz, plan text, goal int, completed int, seen boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated'; end if;
  perform public.award_medals(me);
  return query
    select x.month, x.earned_at, x.plan::text, x.goal, x.completed, x.seen_at is not null
    from public.member_medals x where x.user_id = me order by x.month desc;
end $$;

-- The owner only: the medals of one member, or of everyone when no member is given. Newest first.
create or replace function public.admin_medals(p_user uuid default null)
returns table (user_id uuid, month date, earned_at timestamptz, plan text, goal int, completed int)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  one uuid;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  for one in select distinct s.user_id from public.memberships s where p_user is null or s.user_id = p_user loop
    perform public.award_medals(one);
  end loop;
  return query
    select x.user_id, x.month, x.earned_at, x.plan::text, x.goal, x.completed
    from public.member_medals x where p_user is null or x.user_id = p_user order by x.month desc;
end $$;

revoke execute on function public.award_medals(uuid) from public, anon, authenticated;
revoke execute on function public.my_medals(), public.admin_medals(uuid) from public, anon;
grant execute on function public.my_medals(), public.admin_medals(uuid) to authenticated;

commit;

select 'OK: medals in management are ready' as result;
