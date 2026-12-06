-- Every heritage word headword starts with a lowercase letter. Words entered or imported outside the seed
-- migrations (admin edits, later imports) can still start with a capital: Homiti, Mam, Dežđ, Šoferšajba, Čera.
-- Forward-only and replay-safe: only the first character of a headword that starts with an uppercase letter is
-- lowercased, so a second run matches nothing. Nothing else in the entry changes (meaning, examples, category,
-- sources) and neither do ids or slugs.
-- * Variant forms: heritage_active_word_fields requires variants[0].form = headword for an active word, and the
--   first variant is the headword's own form. So every variant whose form is exactly the old headword gets the same
--   new spelling. Other variant forms are left as they are.
-- * Slug: generated once from the headword and never recomputed (content_slug is lowercase ASCII already), so URLs
--   and slug history are untouched. search_text is accent-folded and lowercased, so it is unchanged.
-- * Uniqueness: headwords are not unique (only slugs are). If lowercasing makes a headword equal to another word's,
--   the migration reports it with a NOTICE and keeps both words; it never merges or deletes.
-- * heritage_daily_words.snapshot keeps the spelling shown on the day it was resolved; resolved snapshots are
--   immutable by design, so they are not rewritten.
-- Croatian capitals are mapped explicitly (Č Ć Đ Š Ž) so the result does not depend on the database locale; lower()
-- covers the rest.
-- The database bumps revision and records a content_revisions row with actor 'import' for each changed word.
begin;
set local app.actor = 'import';

do $$
declare
  clash record;
begin
  for clash in
    with changed as (
      select id, entry->>'headword' as old_headword,
        lower(translate(left(entry->>'headword', 1), 'ČĆĐŠŽ', 'čćđšž')) || substr(entry->>'headword', 2) as new_headword
      from public.heritage_words
      where jsonb_typeof(entry->'headword') = 'string' and entry->>'headword' <> ''
        and left(entry->>'headword', 1) <> lower(translate(left(entry->>'headword', 1), 'ČĆĐŠŽ', 'čćđšž'))
    )
    select c.old_headword, c.new_headword, o.id as other_id, o.entry->>'headword' as other_headword
    from changed c
    join public.heritage_words o on o.id <> c.id and o.entry->>'headword' = c.new_headword
  loop
    raise notice 'Headword % becomes % and now equals the headword of word % (%); both kept',
      clash.old_headword, clash.new_headword, clash.other_id, clash.other_headword;
  end loop;
end $$;

with changed as (
  select id, entry->>'headword' as old_headword,
    lower(translate(left(entry->>'headword', 1), 'ČĆĐŠŽ', 'čćđšž')) || substr(entry->>'headword', 2) as new_headword
  from public.heritage_words
  where jsonb_typeof(entry->'headword') = 'string' and entry->>'headword' <> ''
    and left(entry->>'headword', 1) <> lower(translate(left(entry->>'headword', 1), 'ČĆĐŠŽ', 'čćđšž'))
)
update public.heritage_words w
set entry = case
  when jsonb_typeof(w.entry->'variants') = 'array' then jsonb_set(
    jsonb_set(w.entry, '{headword}', to_jsonb(c.new_headword)),
    '{variants}',
    (select coalesce(jsonb_agg(
        case when jsonb_typeof(v) = 'object' and v->>'form' = c.old_headword
          then jsonb_set(v, '{form}', to_jsonb(c.new_headword)) else v end
        order by n), '[]'::jsonb)
     from jsonb_array_elements(w.entry->'variants') with ordinality as t(v, n)))
  else jsonb_set(w.entry, '{headword}', to_jsonb(c.new_headword))
end
from changed c
where w.id = c.id;

commit;
