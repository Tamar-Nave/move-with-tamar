-- Temporary (Tamar, 1.12): at most 3 places in every upcoming class. Back to 12 with 3_capacity_back_to_12.sql.
-- Also: classes from 12:00 on that ask for 12 hours' notice to cancel get the usual 3 hours, and those with the
-- morning reminder (13 hours before) get the usual 2 hours.
-- Nobody is removed: a class that already has more than 3 registered keeps them, it is just full.
begin;

update public.classes
set capacity = 3
where status = 'scheduled' and starts_at > now() and capacity > 3;

update public.classes
set cancel_hours_before = 3
where status = 'scheduled' and starts_at > now() and cancel_hours_before = 12
  and extract(hour from starts_at at time zone 'Asia/Jerusalem') >= 12;

update public.classes
set reminder_minutes_before = 120
where status = 'scheduled' and starts_at > now() and reminder_minutes_before = 780
  and extract(hour from starts_at at time zone 'Asia/Jerusalem') >= 12;

commit;

select to_char(starts_at at time zone 'Asia/Jerusalem', 'DD.MM HH24:MI') as "מתי",
       capacity as "מקומות", cancel_hours_before as "ביטול עד (שעות)", reminder_minutes_before as "תזכורת (דקות לפני)"
from public.classes
where status = 'scheduled' and starts_at > now()
order by starts_at;
