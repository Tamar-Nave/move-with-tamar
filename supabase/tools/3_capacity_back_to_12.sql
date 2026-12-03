-- For later: every upcoming class with 3 places goes back to 12, and the waiting lists get offers for the new places.
-- (Raising the number of places does not offer them by itself.)
begin;

with raised as (
  update public.classes
  set capacity = 12
  where status = 'scheduled' and starts_at > now() and capacity = 3
  returning id
)
select count(*) as raised from raised;

select public.promote_waitlist(id) from public.classes where status = 'scheduled' and starts_at > now();

commit;

select to_char(starts_at at time zone 'Asia/Jerusalem', 'DD.MM HH24:MI') as "מתי", capacity as "מקומות"
from public.classes
where status = 'scheduled' and starts_at > now()
order by starts_at;
