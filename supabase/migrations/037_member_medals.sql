-- Move with Tamar: a medal for every month in which a member attended all the classes of her plan
-- (8-entry card: the number of entries on the card; unlimited: 12). Only classes marked "הגיעה" count.
-- Medals are written here by the database, never by the app. Months before December 2026 are not counted.
-- Run once in Supabase Dashboard > SQL Editor. Safe to run again. Undo: supabase/rollback/037_rollback.sql

begin; -- all or nothing

create table if not exists public.member_medals (
  user_id uuid not null references public.profiles(id) on delete cascade,
  month date not null,
  plan public.plan_type not null,
  goal int not null check (goal > 0),
  completed int not null,
  earned_at timestamptz not null,
  seen_at timestamptz,
  primary key (user_id, month)
);
alter table public.member_medals enable row level security;
-- No direct access: everything goes through the two functions below, each on her own rows only.
revoke all on public.member_medals from anon, authenticated;

-- Her medals, newest first. Adds the ones she has just earned. A medal she has already been shown stays for good;
-- one she has not been shown yet goes away if the attendance mark behind it was taken back.
create or replace function public.my_medals()
returns table (month date, earned_at timestamptz, plan text, goal int, completed int, seen boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  me uuid := auth.uid();
  this_month date := date_trunc('month', now() at time zone 'Asia/Jerusalem')::date;
  m date;
  card record;
  need int;
  got int;
  reached timestamptz;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  for m in select g::date from generate_series(date '2026-12-01', this_month, interval '1 month') g loop
    -- the card of that month: the newest one still in force, else the newest one that covered it
    select s.plan, s.entries_per_month into card from public.memberships s
      where s.user_id = me and s.starts_on < (m + interval '1 month')::date and s.ends_on >= m
      order by (s.status <> 'ended') desc, s.created_at desc limit 1;
    if not found then continue; end if;
    need := case when card.plan = 'unlimited' then 12 else card.entries_per_month end;
    select count(*)::int, (array_agg(c.starts_at order by c.starts_at))[greatest(need, 1)] into got, reached
      from public.bookings b join public.classes c on c.id = b.class_id
      where b.user_id = me and b.attended is true and c.status <> 'cancelled'
        and date_trunc('month', c.starts_at at time zone 'Asia/Jerusalem')::date = m;
    if need > 0 and got >= need then
      insert into public.member_medals as x (user_id, month, plan, goal, completed, earned_at)
      values (me, m, card.plan, need, got, reached)
      on conflict (user_id, month) do update set completed = greatest(excluded.completed, x.completed);
    else
      delete from public.member_medals x where x.user_id = me and x.month = m and x.seen_at is null;
    end if;
  end loop;
  return query
    select x.month, x.earned_at, x.plan::text, x.goal, x.completed, x.seen_at is not null
    from public.member_medals x where x.user_id = me order by x.month desc;
end $$;

-- The celebration was shown: don't show it again, on any device.
create or replace function public.mark_medals_seen(p_months date[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  update public.member_medals set seen_at = now()
    where user_id = auth.uid() and month = any(p_months) and seen_at is null;
end $$;

revoke execute on function public.my_medals(), public.mark_medals_seen(date[]) from public, anon;
grant execute on function public.my_medals(), public.mark_medals_seen(date[]) to authenticated;

commit;

select 'OK: medals are ready' as result;
