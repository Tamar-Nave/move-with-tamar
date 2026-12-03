-- Read only: every upcoming class with its settings. Changes nothing.
select to_char(c.starts_at at time zone 'Asia/Jerusalem', 'DD.MM HH24:MI') as "מתי",
       coalesce(t.name, c.kind::text) as "סוג",
       c.capacity as "מקומות",
       (select count(*) from public.bookings b where b.class_id = c.id and b.status in ('booked', 'offered')) as "רשומות",
       c.cancel_hours_before as "ביטול עד (שעות)",
       c.reminder_minutes_before as "תזכורת (דקות לפני)",
       to_char(c.created_at at time zone 'Asia/Jerusalem', 'DD.MM') as "נוצר"
from public.classes c
left join public.class_types t on t.id = c.type_id
where c.status = 'scheduled' and c.starts_at > now()
order by c.starts_at;
