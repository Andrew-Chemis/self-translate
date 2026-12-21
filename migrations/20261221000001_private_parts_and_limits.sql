-- Words from a learner's private sentences are stored in the shared parts catalog, so the catalog
-- is private too: a learner reads only the parts of their own progress, and a part goes away with
-- the last row that points at it.

drop policy "parts_select_all" on public.parts;
revoke select on public.parts from anon;

create policy "parts_select_own" on public.parts
  for select to authenticated using (
    exists (
      select 1 from public.learner_parts l
      where l.part_id = parts.id and l.owner_id = (select auth.uid())
    )
  );

-- A learner keeps progress only on words of their own phrases. Without this, whether an insert is
-- accepted would tell them which words other learners have saved.
drop policy "learner_parts_insert_own" on public.learner_parts;
create policy "learner_parts_insert_own" on public.learner_parts
  for insert to authenticated with check (
    (select auth.uid()) = owner_id
    and exists (
      select 1 from public.phrase_parts f
      join public.phrases p on p.id = f.phrase_id
      where f.part_id = learner_parts.part_id and p.owner_id = (select auth.uid())
    )
  );

-- Covers the foreign key and the check in prune_parts.
create index learner_parts_part_idx on public.learner_parts (part_id);

-- Security definer: learners cannot delete from the catalog, and the check must see every learner's rows.
create function public.prune_parts() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  delete from public.parts p
    using (select distinct part_id from gone) g
    where p.id = g.part_id
      and not exists (select 1 from public.learner_parts l where l.part_id = p.id)
      and not exists (select 1 from public.phrase_parts f where f.part_id = p.id);
  return null;
exception when foreign_key_violation then
  -- Another learner has just taken up one of these words, so they stay.
  return null;
end;
$$;

revoke all on function public.prune_parts() from public;

create trigger learner_parts_prune after delete on public.learner_parts
  referencing old table as gone for each statement execute function public.prune_parts();
create trigger phrase_parts_prune after delete on public.phrase_parts
  referencing old table as gone for each statement execute function public.prune_parts();

delete from public.parts p
  where not exists (select 1 from public.learner_parts l where l.part_id = p.id)
    and not exists (select 1 from public.phrase_parts f where f.part_id = p.id);

-- Same rules as in 20261219000001, except that a word also matches the text with the marks removed
-- that wordSurface in shared/parts.ts removes: "e-mail" is the part "email".
create or replace function public.register_phrase_parts(p_phrase_id uuid, p_parts jsonb) returns void
  language plpgsql
  security definer
  set search_path = ''
  as $$
declare
  v_lang text;
  v_text text;
begin
  select target_lang, pg_catalog.lower(natural_text || ' ' || gloss::text)
    into v_lang, v_text
    from public.phrases
    where id = p_phrase_id and owner_id = auth.uid();
  if v_lang is null then
    raise exception 'phrase not found';
  end if;
  v_text := v_text || ' ' || pg_catalog.translate(v_text, ' -‐‑–.,/·:;', '');
  if pg_catalog.jsonb_typeof(p_parts) <> 'array' or pg_catalog.jsonb_array_length(p_parts) > 400 then
    raise exception 'bad parts';
  end if;
  if exists (
    select 1 from pg_catalog.jsonb_array_elements(p_parts) e
    where e->>'lang' is distinct from v_lang
      or e->>'kind' is null
      or e->>'kind' not in ('sound', 'word')
      or e->>'surface' is null
      or (e->>'kind' = 'sound'
        and (pg_catalog.char_length(e->>'surface') > 8 or e->>'surface' ~ '\s'))
      or (e->>'kind' = 'word'
        and pg_catalog.strpos(v_text, pg_catalog.lower(e->>'surface')) = 0)
  ) then
    raise exception 'part does not belong to this phrase';
  end if;

  insert into public.parts (id, lang, kind, surface)
    select e->>'id', e->>'lang', e->>'kind', e->>'surface'
    from pg_catalog.jsonb_array_elements(p_parts) e
    on conflict (id) do nothing;

  insert into public.phrase_parts (phrase_id, part_id, position)
    select p_phrase_id, e->>'id', (e->>'position')::smallint
    from pg_catalog.jsonb_array_elements(p_parts) e
    on conflict (phrase_id, position) do nothing;
end;
$$;

-- The Data API lets a signed-in user insert phrases without the server, so the limits the server
-- applies are also here: the columns it writes, a voice id's length and 300 phrases a learner.
revoke insert on public.phrases from authenticated;
grant insert (target_lang, english, natural_text, literal_text, gloss, timings, voice_id, audio_mp3)
  on public.phrases to authenticated;

alter table public.phrases
  add constraint phrases_voice_id_len check (char_length(voice_id) <= 40) not valid;

-- The server accepts a literal of up to 1200 characters.
alter table public.phrases drop constraint phrases_literal_text_len;
alter table public.phrases
  add constraint phrases_literal_text_len check (char_length(literal_text) <= 1200) not valid;

create function public.limit_saved_phrases() returns trigger
  language plpgsql
  set search_path = ''
  as $$
begin
  -- One insert at a time for a learner, so parallel requests cannot each count the same rows.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('phrases:' || new.owner_id, 0));
  if (select count(*) from public.phrases where owner_id = new.owner_id) >= 300 then
    raise exception 'history is full' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger phrases_limit before insert on public.phrases
  for each row execute function public.limit_saved_phrases();
