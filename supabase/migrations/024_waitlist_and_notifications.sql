-- Move with Tamar: three fixes to the once-a-minute job (claim_notifications).
-- 1) Waitlist offers nobody confirmed in time now expire and move to the next person.
--    The function existed since 001, but nothing ever ran it.
-- 2) No more lost push notifications: the worker may make only 50 outgoing calls per run, so each run now takes
--    at most 45 device deliveries and leaves the rest for the next minute. Before, everything above the limit
--    was marked as sent and never arrived.
-- 3) A push when registration opens.
-- Run once in Supabase Dashboard > SQL Editor. Safe to run again.
-- To undo: supabase/rollback/024_rollback.sql

begin; -- all or nothing

-- ============ Waitlist expiry (was 001) ============
-- "for update skip locked": an offer that is being confirmed at this very moment is left for that confirmation.
create or replace function public.expire_waitlist_offers() returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select id, class_id from public.bookings
           where status = 'offered' and offer_expires_at < now()
           order by offer_expires_at
           for update skip locked loop
    update public.bookings set status = 'cancelled', cancelled_at = now() where id = r.id;
    perform public.promote_waitlist(r.class_id);
  end loop;
end $$;

-- ============ Registration opened ============
-- One push per opening time (not per class), to everyone with a current or upcoming membership, and to the admin.
-- Classes that were already open when they were created ("מיד") send nothing.
create or replace function public.queue_registration_open() returns void
language sql security definer set search_path = public as $$
  with opened as (
    select date_trunc('minute', c.registration_opens_at) as opened_at
    from public.classes c
    where c.status = 'scheduled' and c.starts_at > now()
      and c.registration_opens_at <= now()
      and c.registration_opens_at > now() - interval '15 minutes'
      and c.registration_opens_at > c.created_at + interval '1 minute'
    group by 1
  )
  insert into public.notifications (user_id, kind, ref_id, title, body, url)
  select p.id, 'registration_open',
         md5('registration_open:' || extract(epoch from o.opened_at)::bigint)::uuid,
         'ההרשמה נפתחה!', 'אפשר להירשם עכשיו לאימונים.', '/schedule'
  from opened o cross join public.profiles p
  where p.is_admin or exists (
    select 1 from public.memberships m
    where m.user_id = p.id and m.status = 'active'
      and m.ends_on >= (now() at time zone 'Asia/Jerusalem')::date)
  on conflict do nothing;
$$;

-- ============ Audit log retention (same as 016) ============
-- Repeated here on purpose: the job below calls it, and a database where 016 was never run
-- would otherwise stop sending all notifications.
create or replace function public.cleanup_old_audit_log() returns void
language sql security definer set search_path = public as $$
  delete from public.admin_audit_log where created_at < now() - interval '90 days';
$$;
revoke execute on function public.cleanup_old_audit_log() from public, anon, authenticated;

-- ============ The once-a-minute job (was 016) ============
-- Same signature, so the worker that is already deployed keeps working. p_limit is no longer used.
create or replace function public.claim_notifications(p_secret text, p_limit int default 30)
returns table (sub_endpoint text, sub_p256dh text, sub_auth text, n_title text, n_body text, n_url text)
language plpgsql security definer set search_path = public as $$
declare
  max_pushes constant int := 45; -- Cloudflare free plan: 50 outgoing calls per run, one of them is this call
begin
  if not public.check_cron_secret(p_secret) then raise exception 'forbidden'; end if;
  perform public.expire_waitlist_offers(); -- first, so the next person's push goes out in this same run
  perform public.queue_due_notifications();
  perform public.queue_registration_open();
  perform public.queue_payment_reminder();
  perform public.cleanup_old_messages();
  perform public.cleanup_old_audit_log();
  -- Too old to be worth sending (as before: nothing is sent after 6 hours).
  update public.notifications n set sent_at = now()
    where n.sent_at is null and n.created_at <= now() - interval '6 hours';
  return query
  with queue as (
    -- Waiting notifications, most urgent first, with a running count of the devices they go to.
    select n.id, d.devices,
           sum(d.devices) over (order by case n.kind when 'offer' then 0 when 'registration_open' then 1 else 2 end,
                                         n.created_at, n.id) as running
    from public.notifications n
    cross join lateral (select count(*)::int as devices from public.push_subscriptions s where s.user_id = n.user_id) d
    where n.sent_at is null
  ),
  claimed as (
    update public.notifications n set sent_at = now()
    where n.id in (
      select x.id from public.notifications x
      where x.sent_at is null
        -- the second condition: one person with more devices than the limit must not block the queue
        and x.id in (select q.id from queue q where q.running <= max_pushes or q.running = q.devices)
      for update skip locked)
    returning n.*
  )
  select s.endpoint, s.p256dh, s.auth, c.title, c.body, c.url
  from claimed c join public.push_subscriptions s on s.user_id = c.user_id
  order by case c.kind when 'offer' then 0 when 'registration_open' then 1 else 2 end, c.created_at, c.id;
end $$;

-- Only the database itself needs these.
revoke execute on function public.expire_waitlist_offers(), public.promote_waitlist(uuid), public.queue_registration_open()
  from public, anon, authenticated;

commit;
