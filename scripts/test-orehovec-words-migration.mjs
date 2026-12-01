// Verify the Sveti Petar Orehovec word seed against an already-running local Supabase Postgres.
// Everything is rolled back; no stack lifecycle commands, resets or persistent schema changes.
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const migration = readFileSync(new URL('../supabase/migrations/20261129000000_seed_orehovec_words.sql', import.meta.url), 'utf8')
  .replace(/^(begin|commit);$/gm, '')
const result = spawnSync('docker', ['exec', '-i', 'supabase_db_ksh', 'psql', '-X', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], {
  encoding: 'utf8',
  input: `begin;
set local lock_timeout = '2s';
set local statement_timeout = '30s';
-- Pre-existing words the import must leave alone: every word already in the database (including zdenec, cukor
-- and lasi, which the CSV repeats) and a sentinel with a CSV headword ("Gredenc") under an unrelated id.
create temp table before_words as select id, entry, revision, updated_at from public.heritage_words;
insert into public.heritage_words (id, entry, active)
values ('00000000-0000-4000-8000-000000000001',
  '{"id":"00000000-0000-4000-8000-000000000001","headword":"Gredenc","meaning":{"hr":"zz-sentinel"},"partOfSpeech":"imenica","status":"placeholder","variants":[{"id":"00000000-0000-4000-8000-000000000001-v1","form":"Gredenc","status":"placeholder","usages":[]}],"sources":[{"id":"zz","kind":"editor"}]}'::jsonb,
  false);
create temp table before_count as select count(*) as total from public.heritage_words;
${migration}
create temp table after_first as select id, entry, revision from public.heritage_words;
do $test$
declare
  n int;
  area uuid;
begin
  select entity_id into area from public.content_legacy_ids where kind = 'area' and legacy_id = 'hr-kkz-sveti-petar-orehovec';
  select count(*) into n from public.heritage_words where entry->'sources'->0->>'id' = 'src-sveti-petar-orehovec';
  -- 295 CSV rows minus the existing zdenec, cukor, lasi (3) and the sentinel's gredenc (1) = 291 on the local
  -- database. Other databases may already hold more of the words, so only bound it from above and below.
  if n > 291 or n < 200 then raise exception 'Expected about 291 imported words, found %', n; end if;
  if (select count(*) from public.heritage_words) <> (select total from before_count) + n then
    raise exception 'Import changed the number of other words';
  end if;

  -- Existing entries are untouched.
  if exists (
    select 1 from before_words b join public.heritage_words w using (id)
    where w.entry is distinct from b.entry or w.revision <> b.revision
  ) then raise exception 'An existing word was modified'; end if;
  if (select entry->'meaning'->>'hr' from public.heritage_words where id = '00000000-0000-4000-8000-000000000001') <> 'zz-sentinel' then
    raise exception 'Sentinel word was overwritten';
  end if;
  if exists (select 1 from public.heritage_words where entry->'sources'->0->>'id' = 'src-sveti-petar-orehovec'
    and public.content_fold(entry->>'headword') = 'gredenc') then
    raise exception 'gredenc was imported although a word with that headword exists';
  end if;
  if exists (select 1 from public.heritage_words where entry->'sources'->0->>'id' = 'src-sveti-petar-orehovec'
    and public.content_fold(entry->>'headword') in ('zdenec', 'cukor', 'lasi')
    and exists (select 1 from before_words b where public.content_fold(b.entry->>'headword') = public.content_fold(entry->>'headword'))) then
    raise exception 'A word that already existed was imported again';
  end if;

  -- No duplicate headwords among the imported words, and none are capitalised.
  if exists (select 1 from public.heritage_words where entry->'sources'->0->>'id' = 'src-sveti-petar-orehovec'
    group by public.content_fold(entry->>'headword') having count(*) > 1) then
    raise exception 'Duplicate headwords among imported words';
  end if;
  if exists (select 1 from public.heritage_words where entry->'sources'->0->>'id' = 'src-sveti-petar-orehovec'
    and entry->>'headword' <> lower(entry->>'headword')) then
    raise exception 'A headword kept an uppercase letter';
  end if;

  -- Shape: active, UUID id, community, first variant is the headword used in Sveti Petar Orehovec, one example
  -- holding both the dialect text and the standard translation.
  if exists (
    select 1 from public.heritage_words w
    where entry->'sources'->0->>'id' = 'src-sveti-petar-orehovec'
      and not (w.active and w.entry->>'status' = 'community'
        and w.entry->'variants'->0->>'form' = w.entry->>'headword'
        and w.entry->'variants'->0->'usages'->0->>'areaId' = area::text
        and jsonb_array_length(w.entry->'examples') = 1
        and coalesce(w.entry->'examples'->0->>'text', '') <> ''
        and coalesce(w.entry->'examples'->0->>'translation', '') <> ''
        and w.entry->'examples'->0->>'areaId' = area::text
        and coalesce(w.entry->'meaning'->>'hr', '') <> ''
        and coalesce(w.entry->>'partOfSpeech', '') <> ''
        and w.entry->>'partOfSpeech' !~ '\\m[mžs]\\. r\\.')
  ) then raise exception 'An imported word does not have the expected shape'; end if;
  if exists (select 1 from public.heritage_words where entry->'sources'->0->>'id' = 'src-sveti-petar-orehovec'
    and entry ? 'category' and not (entry->>'category' = any (array['house','yard','clothing','food','time','weather','people','body','animals','work','customs','feelings','function']))) then
    raise exception 'An imported word has a category outside the existing set';
  end if;
  if exists (select 1 from public.heritage_words where entry->'sources'->0->>'id' = 'src-sveti-petar-orehovec'
    and entry->>'category' in ('everyday', 'nature')) then
    raise exception 'Unmapped CSV categories leaked into entries';
  end if;
  select count(*) into n from public.heritage_words where entry->'sources'->0->>'id' = 'src-sveti-petar-orehovec' and not entry ? 'category';
  if n <> 47 then raise exception 'Expected 47 words without category (everyday/nature), found %', n; end if;

  -- Spot check: dialect and standard stay separate, diacritics kept.
  if not exists (select 1 from public.heritage_words where entry->>'headword' = 'vugljić'
    and entry->'examples'->0->>'text' = 'Na vugljiću sem ostavil ključ od hiže.'
    and entry->'examples'->0->>'translation' = 'Na ćošku kuće sam ostavio kljuć od kuće.'
    and entry->>'category' = 'house' and entry->'meaning'->>'hr' = 'vanjski kut kuće') then
    raise exception 'vugljić was not imported as expected';
  end if;

  -- The word-area links were created by the existing trigger.
  select count(*) into n from public.heritage_word_areas wa join public.heritage_words w on w.id = wa.word_id
  where w.entry->'sources'->0->>'id' = 'src-sveti-petar-orehovec' and wa.area_id = area;
  if n <> (select count(*) from public.heritage_words where entry->'sources'->0->>'id' = 'src-sveti-petar-orehovec') then
    raise exception 'Word-area links missing';
  end if;
end $test$;

-- Replaying the migration changes nothing.
${migration}
do $replay$
begin
  if (select count(*) from public.heritage_words) <> (select count(*) from after_first) then
    raise exception 'Replay added words';
  end if;
  if exists (
    select 1 from after_first a join public.heritage_words w using (id)
    where w.entry is distinct from a.entry or w.revision <> a.revision
  ) then raise exception 'Replay modified a word'; end if;
end $replay$;
rollback;
select 'orehovec words migration verified; transaction rolled back' as result;
`
})
process.stdout.write(result.stdout || '')
process.stderr.write(result.stderr || '')
if (result.error) throw result.error
process.exitCode = result.status ?? 1
