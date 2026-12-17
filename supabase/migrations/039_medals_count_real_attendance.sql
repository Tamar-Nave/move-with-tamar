-- Move with Tamar: a cancelled registration or class no longer counts towards a medal, and a medal of the month
-- still running goes away if the attendance behind it is taken back. Nothing is deleted from bookings. Needs 038.
-- Run once in Supabase Dashboard > SQL Editor. Safe to run again. Undo: supabase/rollback/039_rollback.sql

begin; -- all or nothing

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
      where b.user_id = p_user and b.status = 'booked' and b.attended is true and c.status <> 'cancelled'
        and date_trunc('month', c.starts_at at time zone 'Asia/Jerusalem')::date = m;
    if need > 0 and got >= need then
      insert into public.member_medals as x (user_id, month, plan, goal, completed, earned_at)
      values (p_user, m, card.plan, need, got, reached)
      -- the month still running shows today's count; a month that ended never goes down
      on conflict (user_id, month) do update set completed =
        case when x.month = this_month then excluded.completed else greatest(excluded.completed, x.completed) end;
    else
      -- not shown yet: gone. Already shown: gone only while its month is still running and the classes attended
      -- fell below the goal it was earned with (a change of plan alone doesn't take it away).
      delete from public.member_medals x where x.user_id = p_user and x.month = m
        and (x.seen_at is null or (m = this_month and got < x.goal));
    end if;
  end loop;
end $$;

revoke execute on function public.award_medals(uuid) from public, anon, authenticated;

commit;

select 'OK: medals count only real attendance' as result;
