-- Move with Tamar: the owner chooses the days of the payment pause. By default the warning is on the 5th, the names
-- come to her on the 7th and registration is paused on the 8th (a week into the month). Needs 035.
-- In the messages, <יום אחרון> and <יום השהיה> are filled in by themselves.
-- Run once in Supabase Dashboard > SQL Editor. Safe to run again. Undo: supabase/rollback/041_rollback.sql

begin; -- all or nothing

alter table public.payment_settings add column if not exists warn_day int not null default 5;
alter table public.payment_settings add column if not exists hold_day int not null default 8;
alter table public.payment_settings drop constraint if exists payment_settings_days;
alter table public.payment_settings add constraint payment_settings_days
  check (warn_day >= 1 and hold_day <= 28 and warn_day < hold_day);

-- The dates written inside the messages become fill-ins.
alter table public.payment_settings alter column warn_text set default
  'היי <שם>, תזכורת קטנה להסדיר את התשלום ל<חודש> עד ה־<יום אחרון>. מה־<יום השהיה> ההרשמה לאימונים מושהית למי שלא הסדירה 🤍';
update public.payment_settings set
  warn_text = replace(replace(warn_text, 'מה־11', 'מה־<יום השהיה>'), 'ה־10', 'ה־<יום אחרון>'),
  held_text = replace(replace(held_text, 'מה־11', 'מה־<יום השהיה>'), 'ה־10', 'ה־<יום אחרון>');

create or replace function public.unpaid_members(p_now timestamptz) returns setof uuid
language sql stable security definer set search_path = public as $$
  select p.id
  from public.profiles p
  cross join (select (p_now at time zone 'Asia/Jerusalem')::date as today) t
  where not p.is_admin
    and exists (select 1 from public.memberships m
                where m.user_id = p.id and m.status = 'active' and t.today between m.starts_on and m.ends_on)
    and not exists (select 1 from public.membership_payments mp
                    where mp.user_id = p.id and mp.year_month = to_char(t.today, 'YYYY-MM'))
    and (p.created_at at time zone 'Asia/Jerusalem')::date < date_trunc('month', t.today)::date + ((select hold_day from public.payment_settings) - 1);
$$;

create or replace function public.payment_text(p_template text, p_first_name text, p_now timestamptz) returns text
language sql stable security definer set search_path = public as $$
  select replace(replace(replace(replace(p_template,
    '<יום אחרון>', (s.hold_day - 1)::text), '<יום השהיה>', s.hold_day::text), '<שם>', p_first_name), '<חודש>',
    (array['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'])
      [extract(month from p_now at time zone 'Asia/Jerusalem')::int])
  from public.payment_settings s;
$$;

create or replace function public.queue_payment_holds(p_now timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare
  il timestamp := p_now at time zone 'Asia/Jerusalem';
  day_ int := extract(day from il);
  ym text := to_char(il, 'YYYY-MM');
  s public.payment_settings;
  names text;
begin
  select * into s from public.payment_settings;
  if not coalesce(s.auto_on, false) or day_ not in (s.warn_day, s.hold_day - 1, s.hold_day) or il::time < time '09:00' or il::time >= time '21:00' then
    return;
  end if;
  -- not "elsif": the warning and the list to the owner may fall on the same day
  if day_ = s.warn_day then
    insert into public.notifications (user_id, kind, ref_id, title, body, url)
    select p.id, 'pay_warn', md5('pay_warn:' || p.id || ':' || ym)::uuid,
           'תזכורת תשלום', public.payment_text(s.warn_text, p.first_name, p_now), '/'
    from public.unpaid_members(p_now) u join public.profiles p on p.id = u
    on conflict do nothing;
  end if;
  if day_ = s.hold_day - 1 then
    select string_agg(trim(p.first_name || ' ' || coalesce(p.last_name, '')), ', ' order by p.first_name) into names
    from public.unpaid_members(p_now) u join public.profiles p on p.id = u;
    if names is not null then
    insert into public.notifications (user_id, kind, ref_id, title, body, url)
    select p.id, 'pay_list', md5('pay_list:' || p.id || ':' || ym)::uuid, 'לפני השהיית ההרשמה',
           'מחר ב־09:00 תושהה ההרשמה ל: ' || names || '. מי ששילמה, סמני ״שולם״.', '/admin/members'
    from public.profiles p where p.is_admin
    on conflict do nothing;
    end if;
  end if;
  if day_ = s.hold_day then
    -- on that day only: turning the switch on later in a month pauses nobody until the next one
    perform public.hold_members(array(select public.unpaid_members(p_now)), p_now);
  end if;
end $$;

create or replace function public.admin_hold_registration(p_users uuid[]) returns int
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if extract(day from now() at time zone 'Asia/Jerusalem') < (select hold_day from public.payment_settings) then raise exception 'hold_too_early'; end if;
  return public.hold_members(p_users, now());
end $$;

create or replace function public.payment_status_of(p_user uuid, p_now timestamptz) returns jsonb
language sql stable security definer set search_path = public as $$
  select case
    when public.registration_held(p.id, p_now) then jsonb_build_object(
      'state', 'held', 'title', 'ההרשמה לאימונים מושהית', 'body', public.payment_text(s.held_text, p.first_name, p_now))
    when s.auto_on and extract(day from p_now at time zone 'Asia/Jerusalem') between s.warn_day and s.hold_day - 1
         and p.id in (select public.unpaid_members(p_now)) then jsonb_build_object(
      'state', 'warning', 'title', 'תזכורת תשלום', 'body', public.payment_text(s.warn_text, p.first_name, p_now))
  end
  from public.profiles p cross join public.payment_settings s where p.id = p_user;
$$;

revoke execute on function public.unpaid_members(timestamptz), public.payment_text(text, text, timestamptz),
  public.queue_payment_holds(timestamptz), public.payment_status_of(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function public.admin_hold_registration(uuid[]) from public, anon;
grant execute on function public.admin_hold_registration(uuid[]) to authenticated;

commit;

select 'OK: the payment days can now be changed' as result;
