-- Undo 034: the texts come from the app itself again, and a member cannot update her own details through the app.
-- The table of texts, the extra column and the older versions stay (nothing is lost). The app copes without them.

begin;

drop function if exists public.save_legal_texts(jsonb, jsonb, boolean);
drop function if exists public.update_my_details(text, text, text, date);
drop function if exists public.legal_sections_ok(jsonb);
drop policy if exists member_private_read_own on public.member_private;
drop policy if exists legal_versions_read on public.legal_versions;

commit;
