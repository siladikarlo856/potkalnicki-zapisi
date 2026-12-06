-- Two new word categories for the Sveti Petar Orehovec words the import left uncategorised: 'everyday'
-- (Svakodnevica, 36 words) and 'nature' (Priroda, 11 words). They are the CSV's own "everyday" and "nature"
-- categories, which 20261129000000_seed_orehovec_words.sql had no category for. The category set itself lives in
-- code (DAILY_CATEGORIES, topics, daily.category labels), not in the database, so this only assigns them.
-- Forward-only and replay-safe: a word is touched only while it has no category at all, so an editor's later choice
-- (or a second run) is never overwritten. Words are found by the id the import gave them,
-- content_uuid('word:sveti-petar-orehovec:<headword>'); one that is missing is skipped.
begin;
set local app.actor = 'import';

update public.heritage_words w
set entry = jsonb_set(w.entry, '{category}', to_jsonb(v.category))
from (values
  ('vugnuti', 'everyday'),
  ('zmeteljica', 'nature'),
  ('vudriti', 'everyday'),
  ('kričati', 'everyday'),
  ('batunike', 'nature'),
  ('aleluje', 'nature'),
  ('spomenjek', 'everyday'),
  ('pesji stric', 'nature'),
  ('drač', 'nature'),
  ('kukurežnjača', 'nature'),
  ('jagacija', 'nature'),
  ('škoda', 'everyday'),
  ('muzga', 'nature'),
  ('peljati', 'everyday'),
  ('birtija', 'everyday'),
  ('muštra', 'everyday'),
  ('penezi', 'everyday'),
  ('šatofljin', 'everyday'),
  ('ljegitimacija', 'everyday'),
  ('klačiti', 'everyday'),
  ('hurkati', 'everyday'),
  ('revati', 'everyday'),
  ('porinuti', 'everyday'),
  ('veznuti', 'everyday'),
  ('zapreti', 'everyday'),
  ('otpreti', 'everyday'),
  ('zabiti se', 'everyday'),
  ('naklje', 'everyday'),
  ('zljejati', 'everyday'),
  ('obaljiti', 'everyday'),
  ('čera', 'everyday'),
  ('zutra', 'everyday'),
  ('pregzutra', 'everyday'),
  ('kmica', 'nature'),
  ('nabiksati', 'everyday'),
  ('zabit', 'everyday'),
  ('šoferšajba', 'everyday'),
  ('dežđ', 'nature'),
  ('cureti', 'nature'),
  ('podoški', 'everyday'),
  ('prekoljiti', 'everyday'),
  ('mam', 'everyday'),
  ('natutkati', 'everyday'),
  ('homiti', 'everyday'),
  ('čvereti', 'everyday'),
  ('trknuti se', 'everyday'),
  ('vesim', 'everyday')
) as v(headword, category)
where w.id = public.content_uuid('word:sveti-petar-orehovec:' || v.headword)::text
  and w.entry->'sources'->0->>'id' = 'src-sveti-petar-orehovec'
  and not w.entry ? 'category';

commit;
