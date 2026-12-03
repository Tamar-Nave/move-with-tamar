-- Waiting list: 10 minutes to confirm a place (instead of 7) in every class that has not started.
-- Safe to run again. Classes you set by hand to another number are not touched.
begin;

update public.classes
set waitlist_confirm_minutes = 10
where status = 'scheduled' and starts_at > now() and waitlist_confirm_minutes = 7;

commit;

select to_char(starts_at at time zone 'Asia/Jerusalem', 'DD.MM HH24:MI') as "מתי",
       waitlist_confirm_minutes as "דקות לאישור מקום"
from public.classes
where status = 'scheduled' and starts_at > now()
order by starts_at;
