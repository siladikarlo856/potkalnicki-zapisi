// Verify the Orehovec everyday/nature category migration against an already-running local Supabase Postgres.
// Everything is rolled back; no stack lifecycle commands, resets or persistent schema changes.
// Needs 20261129000000_seed_orehovec_words.sql applied (the words it categorises).
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const migration = readFileSync(new URL('../supabase/migrations/20261201010000_orehovec_word_categories.sql', import.meta.url), 'utf8')
  .replace(/^(begin|commit);$/gm, '')
const result = spawnSync('docker', ['exec', '-i', 'supabase_db_ksh', 'psql', '-X', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], {
  encoding: 'utf8',
  input: `begin;
set local lock_timeout = '2s';
set local statement_timeout = '30s';
do $pre$
begin
  if (select count(*) from public.heritage_words where entry->'sources'->0->>'id' = 'src-sveti-petar-orehovec' and not entry ? 'category') <> 47 then
    raise exception 'Expected the 47 uncategorised Orehovec words before the migration; apply the seed migrations first';
  end if;
end $pre$;
-- An editor already categorised one of the 47 words (homiti): that choice must survive.
update public.heritage_words set entry = jsonb_set(entry, '{category}', '"people"') where entry->>'headword' = 'homiti';
create temp table before_words as select id, entry, revision, slug, active from public.heritage_words;
${migration}
create temp table after_first as select id, entry, revision from public.heritage_words;
do $test$
declare
  n int;
begin
  select count(*) into n from public.heritage_words where entry->>'category' = 'everyday' and entry->'sources'->0->>'id' = 'src-sveti-petar-orehovec';
  if n <> 35 then raise exception 'Expected 35 everyday words (36 minus the one an editor set), found %', n; end if;
  select count(*) into n from public.heritage_words where entry->>'category' = 'nature' and entry->'sources'->0->>'id' = 'src-sveti-petar-orehovec';
  if n <> 11 then raise exception 'Expected 11 nature words, found %', n; end if;
  if (select entry->>'category' from public.heritage_words where entry->>'headword' = 'homiti') <> 'people' then
    raise exception 'An existing category was overwritten';
  end if;
  if (select entry->>'category' from public.heritage_words where entry->>'headword' = 'dežđ') <> 'nature'
    or (select entry->>'category' from public.heritage_words where entry->>'headword' = 'čera') <> 'everyday'
    or (select entry->>'category' from public.heritage_words where entry->>'headword' = 'trknuti se') <> 'everyday' then
    raise exception 'Spot-checked words have the wrong category';
  end if;

  -- Nothing but the category of those 46 words changed: same ids, slugs, headwords, meanings, examples.
  if (select count(*) from public.heritage_words) <> (select count(*) from before_words) then raise exception 'Word count changed'; end if;
  if exists (
    select 1 from before_words b join public.heritage_words w using (id)
    where (w.entry - 'category') is distinct from (b.entry - 'category') or w.slug is distinct from b.slug or w.active <> b.active
  ) then raise exception 'More than the category changed'; end if;
  select count(*) into n from before_words b join public.heritage_words w using (id) where w.entry is distinct from b.entry;
  if n <> 46 then raise exception 'Expected 46 changed words, found %', n; end if;
  if exists (select 1 from before_words b join public.heritage_words w using (id)
    where w.entry is not distinct from b.entry and w.revision <> b.revision) then
    raise exception 'An untouched word was revised';
  end if;
end $test$;

-- Replaying the migration changes nothing.
${migration}
do $replay$
begin
  if exists (
    select 1 from after_first a join public.heritage_words w using (id)
    where w.entry is distinct from a.entry or w.revision <> a.revision
  ) then raise exception 'Replay modified a word'; end if;
end $replay$;
rollback;
select 'orehovec word categories migration verified; transaction rolled back' as result;
`
})
process.stdout.write(result.stdout || '')
process.stderr.write(result.stderr || '')
if (result.error) throw result.error
process.exitCode = result.status ?? 1
