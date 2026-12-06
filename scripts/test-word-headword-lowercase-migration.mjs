// Verify the headword lowercase migration against an already-running local Supabase Postgres.
// Everything is rolled back; no stack lifecycle commands, resets or persistent schema changes.
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const migration = readFileSync(new URL('../supabase/migrations/20261201000000_lowercase_word_headwords.sql', import.meta.url), 'utf8')
  .replace(/^(begin|commit);$/gm, '')

// A sentinel word: id suffix, headword, active, variants (forms), optional extra entry fields.
const words = [
  ['01', 'Homitizz', true, ['Homitizz']],
  ['02', 'Čzzera', true, ['Čzzera', 'Čzzerica']],
  ['03', 'Šzzoferšajba', true, ['Šzzoferšajba']],
  ['04', 'Žzzaba', false, ['Žzzaba']],
  ['05', 'Đzzak', true, ['Đzzak']],
  ['06', 'Ćzzup', true, ['Ćzzup', 'Ćzzup (dvoslog)']],
  ['07', 'Dežđzz', true, ['Dežđzz']],
  ['08', 'Trknuti zz se', true, ['Trknuti zz se', 'trknuti zz se (sam)']],
  ['09', 'Mamzz', true, ['Mamzz']],
  ['0a', 'mamzz', true, ['mamzz']], // collides with 09 once lowercased
  ['0b', 'lowerzz', true, ['lowerzz']],
  ['0c', 'Zzrazlicit', true, ['Zzrazlicit', 'Zzdrugi oblik']], // second variant differs from the headword
  ['0d', '1zzbroj', false, ['1zzbroj']],
  ['0e', 'ÉzzTest', false, ['ÉzzTest']] // non-Croatian capital: lower() handles it too
]
const id = suffix => `00000000-0000-4000-8000-0000000000${suffix}`
const values = words.map(([suffix, headword, active, forms]) => {
  const entry = {
    id: id(suffix), headword, meaning: { hr: `Značenje ${headword}`, en: `Meaning ${headword}` }, partOfSpeech: 'imenica',
    status: 'community', category: 'house',
    variants: forms.map((form, i) => ({ id: `${id(suffix)}-v${i + 1}`, form, status: 'community', usages: [] })),
    examples: [{ text: `Primjer ${headword}`, translation: `Prijevod ${headword}` }],
    sources: [{ id: 'zz', kind: 'editor' }]
  }
  return `('${id(suffix)}', '${JSON.stringify(entry).replaceAll('\'', '\'\'')}'::jsonb, ${active})`
}).join(',\n')

const result = spawnSync('docker', ['exec', '-i', 'supabase_db_ksh', 'psql', '-X', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], {
  encoding: 'utf8',
  input: `begin;
set local lock_timeout = '2s';
set local statement_timeout = '30s';
-- Words that exist before the sentinels: they must be untouched (a database with every migration applied has no
-- capitalised headword, so the sentinels below are what the migration acts on).
create temp table before_words as select id, entry, revision, slug, updated_at from public.heritage_words;
insert into public.heritage_words (id, entry, active) values
${values};
create temp table sentinel_before as
  select id, entry, revision, slug, active from public.heritage_words where id like '00000000-0000-4000-8000-0000000000__';
create temp table audit_before as select count(*) as cnt from public.content_revisions where entity_kind = 'word';
${migration}
create temp table after_first as select id, entry, revision, slug from public.heritage_words;
do $test$
declare
  n int;
begin
  -- Every changed headword starts lowercase, nothing else about the sentinels' headwords moved.
  if (select entry->>'headword' from public.heritage_words where id = '${id('01')}') <> 'homitizz' then raise exception 'Homitizz'; end if;
  if (select entry->>'headword' from public.heritage_words where id = '${id('02')}') <> 'čzzera' then raise exception 'Č'; end if;
  if (select entry->>'headword' from public.heritage_words where id = '${id('03')}') <> 'šzzoferšajba' then raise exception 'Š'; end if;
  if (select entry->>'headword' from public.heritage_words where id = '${id('04')}') <> 'žzzaba' then raise exception 'Ž'; end if;
  if (select entry->>'headword' from public.heritage_words where id = '${id('05')}') <> 'đzzak' then raise exception 'Đ'; end if;
  if (select entry->>'headword' from public.heritage_words where id = '${id('06')}') <> 'ćzzup' then raise exception 'Ć'; end if;
  if (select entry->>'headword' from public.heritage_words where id = '${id('07')}') <> 'dežđzz' then raise exception 'Dežđ: only the first character may change'; end if;
  if (select entry->>'headword' from public.heritage_words where id = '${id('08')}') <> 'trknuti zz se' then raise exception 'Trknuti se: later words must be kept'; end if;
  if (select entry->>'headword' from public.heritage_words where id = '${id('0c')}') <> 'zzrazlicit' then raise exception 'Zzrazlicit'; end if;
  if (select entry->>'headword' from public.heritage_words where id = '${id('0e')}') <> 'ézzTest' then raise exception 'É'; end if;
  -- Digits and already lowercase headwords are left alone, including their revision.
  if exists (select 1 from public.heritage_words w join sentinel_before s using (id)
    where id in ('${id('0a')}', '${id('0b')}', '${id('0d')}') and (w.entry is distinct from s.entry or w.revision <> s.revision)) then
    raise exception 'A headword that did not start with a capital was modified';
  end if;

  -- No headword in the database starts with an uppercase letter any more.
  if exists (select 1 from public.heritage_words
    where jsonb_typeof(entry->'headword') = 'string' and entry->>'headword' <> ''
      and left(entry->>'headword', 1) <> lower(translate(left(entry->>'headword', 1), 'ČĆĐŠŽ', 'čćđšž'))) then
    raise exception 'A headword still starts with an uppercase letter';
  end if;

  -- Variant forms equal to the old headword follow it (an active word needs variants[0].form = headword);
  -- other forms are kept as they were, whatever their case.
  if exists (select 1 from public.heritage_words where active and entry->'variants'->0->>'form' <> entry->>'headword') then
    raise exception 'An active word lost variants[0].form = headword';
  end if;
  if (select entry->'variants'->0->>'form' from public.heritage_words where id = '${id('01')}') <> 'homitizz' then raise exception 'Variant of Homitizz'; end if;
  if (select entry->'variants'->1->>'form' from public.heritage_words where id = '${id('02')}') <> 'Čzzerica' then raise exception 'A different variant form was changed'; end if;
  if (select entry->'variants'->1->>'form' from public.heritage_words where id = '${id('0c')}') <> 'Zzdrugi oblik' then raise exception 'A different variant form was changed (0c)'; end if;
  if (select entry->'variants'->1->>'form' from public.heritage_words where id = '${id('08')}') <> 'trknuti zz se (sam)' then raise exception 'Second variant of 08'; end if;

  -- Everything but the headword and the matching variant form is identical: ids, slugs, meanings, examples,
  -- category, source, variant ids and order.
  if exists (
    select 1 from public.heritage_words w join sentinel_before s using (id)
    where w.id like '00000000-0000-4000-8000-0000000000__'
      and (w.slug is distinct from s.slug or w.active <> s.active
        or (w.entry - 'headword' - 'variants') is distinct from (s.entry - 'headword' - 'variants')
        or (select jsonb_agg(v - 'form' order by ord) from jsonb_array_elements(w.entry->'variants') with ordinality t(v, ord))
          is distinct from (select jsonb_agg(v - 'form' order by ord) from jsonb_array_elements(s.entry->'variants') with ordinality t(v, ord)))
  ) then raise exception 'The migration changed more than headwords and matching variant forms'; end if;

  -- Slugs of all sentinels stay (lowercase ASCII, generated from the original headword).
  if (select slug from public.heritage_words where id = '${id('02')}') is distinct from (select slug from sentinel_before where id = '${id('02')}') then
    raise exception 'A slug changed';
  end if;

  -- Words that existed before the sentinels are untouched.
  if exists (select 1 from before_words b join public.heritage_words w using (id)
    where w.entry is distinct from b.entry or w.revision <> b.revision or w.slug is distinct from b.slug) then
    raise exception 'An existing word was modified';
  end if;
  if (select count(*) from public.heritage_words) <> (select count(*) from before_words) + ${words.length} then
    raise exception 'The migration added or removed words';
  end if;

  -- Changed words (all sentinels with a capital first letter: 01-09, 0c, 0e) got one history row each with actor
  -- import and a bumped revision; the colliding words are both kept.
  select count(*) into n from public.heritage_words w join sentinel_before s using (id) where w.revision = s.revision + 1;
  if n <> 11 then raise exception 'Expected 11 changed words, found %', n; end if;
  select count(*) - (select cnt from audit_before) into n from public.content_revisions where entity_kind = 'word';
  if n <> 11 then raise exception 'Expected 11 history rows, found %', n; end if;
  if exists (select 1 from public.content_revisions where entity_kind = 'word' and entity_id::text like '00000000-0000-4000-8000-0000000000__'
    and action = 'update' and actor <> 'import') then raise exception 'History rows must carry actor import'; end if;
  if (select count(*) from public.heritage_words where entry->>'headword' = 'mamzz') <> 2 then raise exception 'The colliding words must both be kept'; end if;

  -- search_text is still the accent-folded form of the entry.
  if exists (select 1 from public.heritage_words where search_text <> public.heritage_word_search_text(entry)) then
    raise exception 'search_text is out of date';
  end if;
end $test$;

-- Replaying the migration changes nothing.
${migration}
do $replay$
begin
  if (select count(*) from public.heritage_words) <> (select count(*) from after_first) then raise exception 'Replay changed the number of words'; end if;
  if exists (select 1 from after_first a join public.heritage_words w using (id)
    where w.entry is distinct from a.entry or w.revision <> a.revision or w.slug is distinct from a.slug) then
    raise exception 'Replay modified a word';
  end if;
end $replay$;
rollback;
select 'word headword lowercase migration verified; transaction rolled back' as result;
`
})
process.stdout.write(result.stdout || '')
process.stderr.write(result.stderr || '')
if (result.error) throw result.error
process.exitCode = result.status ?? 1
