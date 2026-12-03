-- Move with Tamar: one recipe category instead of two. "נשנושים" is merged into "קינוחים".
-- Only the category names change; recipes, ingredients and photos are not touched.
-- Run once in Supabase Dashboard > SQL Editor, BEFORE deploying the app version without "נשנושים". Safe to run again.

begin; -- all or nothing

-- Replace the name inside the list, keeping the order and never listing "קינוחים" twice.
update public.recipes r
set categories = (
  select array_agg(x.name order by x.place)
  from (
    select case when u.name = 'נשנושים' then 'קינוחים' else u.name end as name, min(u.place) as place
    from unnest(r.categories) with ordinality as u(name, place)
    group by 1
  ) x
)
where 'נשנושים' = any (r.categories);

-- The single `category` column is the first one of the list (older app versions read it).
update public.recipes set category = coalesce(categories[1], 'קינוחים') where category = 'נשנושים';

commit;
