-- Undo 036: no reviews can be read or written and the usage numbers are gone. The reviews table stays with what it holds.

begin;

drop function if exists public.recipe_reviews_of(uuid);
drop function if exists public.save_review(uuid, int, text, text);
drop function if exists public.delete_review(uuid);
drop function if exists public.recipe_ratings();
drop function if exists public.admin_usage_extras();

commit;
