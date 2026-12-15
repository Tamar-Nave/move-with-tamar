-- Move with Tamar: (1) members rate a recipe and may add a few words and a photo. Signed-in members see the reviews
-- with the writer's first name. (2) Two numbers the admin's usage screen cannot read directly.
-- A photo is stored in the row itself (shrunk by the app), so deleting the review or the member removes it too.
-- Run once in Supabase Dashboard > SQL Editor. Safe to run again. Undo: supabase/rollback/036_rollback.sql

begin; -- all or nothing

-- ============ Reviews ============
-- One per member and recipe. No direct access: everything goes through the functions below.
create table if not exists public.recipe_reviews (
  user_id uuid not null references public.profiles(id) on delete cascade,
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  id uuid not null default gen_random_uuid() unique,
  rating int not null check (rating between 1 and 5),
  body text not null default '' check (length(body) <= 500),
  photo text check (photo like 'data:image/jpeg;base64,%' and length(photo) <= 220000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, recipe_id)
);
create index if not exists recipe_reviews_recipe on public.recipe_reviews (recipe_id);
alter table public.recipe_reviews enable row level security;
revoke all on public.recipe_reviews from anon, authenticated;

-- First name only; the admin also gets the last name. No user ids leave the database.
create or replace function public.recipe_reviews_of(p_recipe uuid)
returns table (review_id uuid, rating int, body text, photo text, written_at timestamptz, author text, mine boolean)
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  return query
  select r.id, r.rating, r.body, r.photo, r.updated_at,
         case when public.is_admin() then trim(p.first_name || ' ' || coalesce(p.last_name, '')) else p.first_name end,
         r.user_id = auth.uid()
  from public.recipe_reviews r join public.profiles p on p.id = r.user_id
  where r.recipe_id = p_recipe
  order by (r.user_id = auth.uid()) desc, r.updated_at desc;
end $$;

create or replace function public.save_review(p_recipe uuid, p_rating int, p_body text default '', p_photo text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  insert into public.recipe_reviews (user_id, recipe_id, rating, body, photo)
  values (auth.uid(), p_recipe, p_rating, trim(coalesce(p_body, '')), p_photo)
  on conflict (user_id, recipe_id) do update
    set rating = excluded.rating, body = excluded.body, photo = excluded.photo, updated_at = now();
end $$;

-- Her own, or any of them for the admin.
create or replace function public.delete_review(p_review uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  delete from public.recipe_reviews where id = p_review and (user_id = auth.uid() or public.is_admin());
  if not found then raise exception 'forbidden'; end if;
end $$;

create or replace function public.recipe_ratings()
returns table (recipe_id uuid, average numeric, reviews int)
language sql stable security definer set search_path = public as $$
  select r.recipe_id, round(avg(r.rating), 1), count(*)::int
  from public.recipe_reviews r where auth.uid() is not null group by r.recipe_id;
$$;

-- ============ Usage screen ============
-- Who has notifications on, and how many members saved each recipe (counts only, not who).
create or replace function public.admin_usage_extras() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'push', coalesce((select jsonb_agg(distinct s.user_id) from public.push_subscriptions s), '[]'::jsonb),
    'favorites', coalesce((select jsonb_agg(jsonb_build_object('recipe_id', f.recipe_id, 'n', f.n) order by f.n desc)
                           from (select recipe_id, count(*)::int as n from public.recipe_favorites group by recipe_id) f), '[]'::jsonb),
    'latest_reviews', coalesce((select jsonb_agg(x) from (
        select r.recipe_id, r.rating, r.body, trim(p.first_name || ' ' || coalesce(p.last_name, '')) as author, r.updated_at
        from public.recipe_reviews r join public.profiles p on p.id = r.user_id
        order by r.updated_at desc limit 3) x), '[]'::jsonb));
end $$;

-- ============ Who may call what ============
revoke execute on function public.recipe_reviews_of(uuid), public.save_review(uuid, int, text, text),
  public.delete_review(uuid), public.recipe_ratings(), public.admin_usage_extras() from public, anon;
grant execute on function public.recipe_reviews_of(uuid), public.save_review(uuid, int, text, text),
  public.delete_review(uuid), public.recipe_ratings(), public.admin_usage_extras() to authenticated;

commit;

select 'OK: recipe reviews and the usage numbers are ready' as result;
