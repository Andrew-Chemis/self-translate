-- Run after stub.sql and every migration, as a superuser. Each block raises on a failed expectation.
\set ON_ERROR_STOP on

create function pg_temp.as_user(sub text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', sub, false)
$$;

set role authenticated;
select pg_temp.as_user('u1');

insert into public.phrases (target_lang, english, natural_text, literal_text, gloss, voice_id, audio_mp3)
  values ('ja', 'Coffee please', 'コーヒーをください', 'coffee please',
    '[{"word":"コーヒー","reading":"こーひー","meaning":"coffee"},{"word":"を","reading":"を","meaning":""}]',
    'Kazuha', 'AAAA');
insert into public.phrases (target_lang, english, natural_text, literal_text, gloss, voice_id, audio_mp3)
  values ('es', 'Hello', 'Hola', 'hello', '[{"word":"Hola","reading":"","meaning":"hello"}]', 'Lucia', 'AAAA');

-- A katakana word registers: its sounds are not substrings of the phrase text.
select public.register_phrase_parts(
  (select id from public.phrases where target_lang = 'ja'),
  '[{"id":"ja:w:コーヒー","lang":"ja","kind":"word","surface":"コーヒー","reading":"x","meaning":"y","position":0},
    {"id":"ja:s:こ","lang":"ja","kind":"sound","surface":"こ","position":1},
    {"id":"ja:s:ー","lang":"ja","kind":"sound","surface":"ー","position":2},
    {"id":"ja:s:ひ","lang":"ja","kind":"sound","surface":"ひ","position":3}]'::jsonb);

do $$ begin
  if (select count(*) from public.phrase_parts) <> 4 then raise exception 'phrase_parts not written'; end if;
end $$;

-- A word that is not in the phrase, a wrong language and a pattern kind are refused.
do $$ declare id uuid := (select id from public.phrases where target_lang = 'ja'); begin
  begin
    perform public.register_phrase_parts(id, '[{"id":"ja:w:猫","lang":"ja","kind":"word","surface":"猫","position":9}]'::jsonb);
    raise exception 'foreign word accepted';
  exception when raise_exception then
    if sqlerrm <> 'part does not belong to this phrase' then raise; end if;
  end;
  begin
    perform public.register_phrase_parts(id, '[{"id":"es:s:rí","lang":"es","kind":"sound","surface":"rí","position":9}]'::jsonb);
    raise exception 'wrong language accepted';
  exception when raise_exception then
    if sqlerrm <> 'part does not belong to this phrase' then raise; end if;
  end;
  begin
    perform public.register_phrase_parts(id, '[{"id":"ja:p:ください","lang":"ja","kind":"pattern","surface":"ください","position":9}]'::jsonb);
    raise exception 'pattern accepted';
  exception when raise_exception then
    if sqlerrm <> 'part does not belong to this phrase' then raise; end if;
  end;
end $$;

-- Spanish: a capitalised word registers against its lowercase surface.
select public.register_phrase_parts(
  (select id from public.phrases where target_lang = 'es'),
  '[{"id":"es:w:hola","lang":"es","kind":"word","surface":"hola","position":0},
    {"id":"es:s:ho","lang":"es","kind":"sound","surface":"ho","position":1}]'::jsonb);

-- Italian: a capitalised word and its digraph syllable register, with an attempt and a proof.
insert into public.phrases (target_lang, english, natural_text, literal_text, gloss, voice_id, audio_mp3)
  values ('it', 'Water, please.', 'Acqua, per favore.', 'water, for favour',
    '[{"word":"Acqua","reading":"","meaning":"water"},{"word":"per","reading":"","meaning":"for"},{"word":"favore","reading":"","meaning":"favour"}]',
    'Bianca', 'AAAA');
select public.register_phrase_parts(
  (select id from public.phrases where target_lang = 'it'),
  '[{"id":"it:w:acqua","lang":"it","kind":"word","surface":"acqua","position":0},
    {"id":"it:s:ac","lang":"it","kind":"sound","surface":"ac","position":1},
    {"id":"it:s:qua","lang":"it","kind":"sound","surface":"qua","position":2}]'::jsonb);
insert into public.attempts (phrase_id, lang, mode, match_percent, missed_part_ids)
  values ((select id from public.phrases where target_lang = 'it'), 'it', 'full', 50, '{it:s:qua}');
insert into public.proofs (lang, week_start, scenario, turns, score, retest_at)
  values ('it', '2026-12-14', 'Asking where something is', '[{"who":"learner","text":"dov'' la stazione","match":100,"missed":[]}]', 100, now() + interval '7 days');
-- Italian: an elided word keeps its apostrophe in the surface and the id, and a capital È at the
-- start of a sentence registers against its lowercase surface.
insert into public.phrases (target_lang, english, natural_text, literal_text, gloss, voice_id, audio_mp3)
  values ('it', 'Where is the bathroom?', 'Dov''è il bagno?', 'where is the bathroom',
    '[{"word":"Dov''è","reading":"","meaning":"where is"},{"word":"il","reading":"","meaning":"the"},{"word":"bagno","reading":"","meaning":"bathroom"}]',
    'Bianca', 'AAAA');
select public.register_phrase_parts(
  (select id from public.phrases where natural_text = 'Dov''è il bagno?'),
  '[{"id":"it:w:dov''è","lang":"it","kind":"word","surface":"dov''è","position":0},
    {"id":"it:s:dov","lang":"it","kind":"sound","surface":"dov","position":1},
    {"id":"it:s:è","lang":"it","kind":"sound","surface":"è","position":2}]'::jsonb);
insert into public.phrases (target_lang, english, natural_text, literal_text, gloss, voice_id, audio_mp3)
  values ('it', 'It is the bathroom.', 'È il bagno.', 'is the bathroom',
    '[{"word":"È","reading":"","meaning":"is"},{"word":"il","reading":"","meaning":"the"},{"word":"bagno","reading":"","meaning":"bathroom"}]',
    'Bianca', 'AAAA');
select public.register_phrase_parts(
  (select id from public.phrases where natural_text = 'È il bagno.'),
  '[{"id":"it:w:è","lang":"it","kind":"word","surface":"è","position":0}]'::jsonb);
do $$ begin
  if (select count(*) from public.phrase_parts where part_id in ('it:w:dov''è', 'it:w:è')) <> 2 then
    raise exception 'elided or capital-accent Italian word not registered';
  end if;
end $$;
do $$ begin
  begin
    insert into public.phrases (target_lang, english, natural_text, literal_text, gloss, voice_id, audio_mp3)
      values ('fr', 'Hello', 'Bonjour', 'hello', '[]', 'Lea', 'AAAA');
    raise exception 'unknown language accepted';
  exception when check_violation then null;
  end;
end $$;

-- save_part_states: insert, then update, with the key columns untouched.
select public.save_part_states('[{"part_id":"ja:w:コーヒー","stability":1.5,"difficulty":5,"due_at":"2026-12-20T00:00:00Z","reps":1,"lapses":0,"state":1,"learning_steps":0,"scheduled_days":1,"last_review_at":"2026-12-19T00:00:00Z"}]'::jsonb);
select public.save_part_states('[{"part_id":"ja:w:コーヒー","stability":3,"difficulty":6,"due_at":"2026-12-25T00:00:00Z","reps":2,"lapses":1,"state":2,"learning_steps":0,"scheduled_days":6,"last_review_at":null},
  {"part_id":"ja:s:こ","stability":1,"difficulty":4,"due_at":"2026-12-20T00:00:00Z","reps":1,"lapses":0,"state":1,"learning_steps":0,"scheduled_days":1,"last_review_at":null}]'::jsonb);
do $$ begin
  if (select count(*) from public.learner_parts) <> 2 then raise exception 'learner_parts count'; end if;
  if (select reps from public.learner_parts where part_id = 'ja:w:コーヒー') <> 2 then raise exception 'state not updated'; end if;
end $$;

-- A batch that still holds a word of a deleted phrase saves the rest.
insert into public.phrases (target_lang, english, natural_text, literal_text, gloss, voice_id, audio_mp3)
  values ('es', 'Bye', 'Adiós', 'bye', '[]', 'Lucia', 'AAAA');
select public.register_phrase_parts(
  (select id from public.phrases where natural_text = 'Adiós'),
  '[{"id":"es:w:adiós","lang":"es","kind":"word","surface":"adiós","position":0}]'::jsonb);
select public.save_part_states('[{"part_id":"es:w:adiós","stability":1,"difficulty":4,"due_at":"2026-12-20T00:00:00Z","reps":1,"lapses":0,"state":1,"learning_steps":0,"scheduled_days":1,"last_review_at":null}]'::jsonb);
delete from public.phrases where natural_text = 'Adiós';
select public.save_part_states('[{"part_id":"es:w:adiós","stability":1,"difficulty":4,"due_at":"2026-12-20T00:00:00Z","reps":5,"lapses":0,"state":1,"learning_steps":0,"scheduled_days":1,"last_review_at":null},
  {"part_id":"ja:s:こ","stability":1,"difficulty":4,"due_at":"2026-12-20T00:00:00Z","reps":7,"lapses":0,"state":1,"learning_steps":0,"scheduled_days":1,"last_review_at":null}]'::jsonb);
do $$ begin
  if (select reps from public.learner_parts where part_id = 'ja:s:こ') <> 7 then raise exception 'the rest of the batch was not saved'; end if;
end $$;
delete from public.learner_parts where part_id = 'es:w:adiós';

-- The direct PostgREST-style upsert that the grant refuses stays refused.
do $$ begin
  begin
    insert into public.learner_parts (part_id, due_at) values ('ja:w:コーヒー', now())
      on conflict (owner_id, part_id) do update set part_id = excluded.part_id;
    raise exception 'key column update allowed';
  exception when insufficient_privilege then null;
  end;
end $$;

-- save_daily_session twice.
select public.save_daily_session('2026-12-19', 3, 1, 60, false);
select public.save_daily_session('2026-12-19', 3, 3, 400, true);
do $$ begin
  if (select count(*) from public.daily_sessions) <> 1 then raise exception 'session rows'; end if;
  if not (select finished from public.daily_sessions where day = '2026-12-19') then raise exception 'session not updated'; end if;
end $$;

insert into public.attempts (phrase_id, lang, mode, match_percent, missed_part_ids)
  values ((select id from public.phrases where target_lang = 'ja'), 'ja', 'full', 80, '{ja:s:こ}');
insert into public.proofs (lang, week_start, scenario, turns, score, retest_at)
  values ('ja', '2026-12-14', 'Ordering a drink at a cafe', '[{"who":"learner","text":"x","match":50,"missed":[]}]', 50, now() + interval '7 days');

-- Another user sees none of it and cannot write into it.
select pg_temp.as_user('u2');
do $$ begin
  if (select count(*) from public.phrase_parts) <> 0 then raise exception 'phrase_parts leaked'; end if;
  if (select count(*) from public.learner_parts) <> 0 then raise exception 'learner_parts leaked'; end if;
  if (select count(*) from public.attempts) <> 0 then raise exception 'attempts leaked'; end if;
  if (select count(*) from public.daily_sessions) <> 0 then raise exception 'sessions leaked'; end if;
  if (select count(*) from public.proofs) <> 0 then raise exception 'proofs leaked'; end if;
  if (select count(*) from public.parts) <> 0 then raise exception 'another learner''s words leaked'; end if;
  begin
    perform public.register_phrase_parts(
      (select id from public.phrases where target_lang = 'ja' limit 1), '[]'::jsonb);
  exception when raise_exception then null;
  end;
end $$;
-- Progress on a word that is only in another learner's phrase is refused.
do $$ begin
  begin
    insert into public.learner_parts (part_id, due_at) values ('ja:w:コーヒー', now());
    raise exception 'another learner''s word accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
-- u2's own state rows do not touch u1's.
insert into public.phrases (target_lang, english, natural_text, literal_text, gloss, voice_id, audio_mp3)
  values ('ja', 'Coffee', 'コーヒー', 'coffee', '[]', 'Kazuha', 'AAAA');
select public.register_phrase_parts(
  (select id from public.phrases),
  '[{"id":"ja:w:コーヒー","lang":"ja","kind":"word","surface":"コーヒー","position":0}]'::jsonb);
select public.save_part_states('[{"part_id":"ja:w:コーヒー","stability":9,"difficulty":1,"due_at":"2027-01-01T00:00:00Z","reps":9,"lapses":0,"state":2,"learning_steps":0,"scheduled_days":9,"last_review_at":null}]'::jsonb);
select public.save_daily_session('2026-12-19', 1, 1, 1, true);
select pg_temp.as_user('u1');
do $$ begin
  if (select reps from public.learner_parts where part_id = 'ja:w:コーヒー') <> 2 then raise exception 'u2 changed u1 state'; end if;
  if (select seconds from public.daily_sessions) <> 400 then raise exception 'u2 changed u1 session'; end if;
end $$;

-- The catalog has no client write path.
do $$ begin
  begin
    insert into public.parts (id, lang, kind, surface) values ('ja:w:x', 'ja', 'word', 'x');
    raise exception 'direct catalog insert allowed';
  exception when insufficient_privilege then null;
  end;
end $$;

-- A learner reads the words of their own progress, and no others.
do $$ begin
  if (select count(*) from public.parts) <> 2 then raise exception 'own parts not readable'; end if;
end $$;

-- A hyphenated word registers under the surface the client gives it.
insert into public.phrases (target_lang, english, natural_text, literal_text, gloss, voice_id, audio_mp3)
  values ('es', 'Send me an email.', 'Mándame un e-mail.', 'send me an email', '[]', 'Lucia', 'AAAA');
select public.register_phrase_parts(
  (select id from public.phrases where natural_text = 'Mándame un e-mail.'),
  '[{"id":"es:w:email","lang":"es","kind":"word","surface":"email","position":0}]'::jsonb);

-- Only the columns the server writes can be inserted, and a voice id is short.
do $$ begin
  begin
    insert into public.phrases (target_lang, english, natural_text, literal_text, gloss, voice_id, audio_mp3, practice_count)
      values ('es', 'x', 'x', 'x', '[]', 'Lucia', 'AAAA', 5);
    raise exception 'practice_count accepted on insert';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.phrases (target_lang, english, natural_text, literal_text, gloss, voice_id, audio_mp3)
      values ('es', 'x', 'x', 'x', '[]', repeat('x', 41), 'AAAA');
    raise exception 'long voice id accepted';
  exception when check_violation then null;
  end;
end $$;

-- History stops at 300 phrases a learner, also inside one statement.
do $$ begin
  begin
    insert into public.phrases (target_lang, english, natural_text, literal_text, gloss, voice_id, audio_mp3)
      select 'es', 'x', 'x', 'x', '[]', 'Lucia', 'AAAA' from generate_series(1, 301);
    raise exception 'more than 300 phrases accepted';
  exception when check_violation then
    if sqlerrm <> 'history is full' then raise; end if;
  end;
end $$;

reset role;
do $$ begin
  if exists (select 1 from public.parts where reading <> '' or meaning <> '') then
    raise exception 'client reading or meaning reached the shared catalog';
  end if;
end $$;

-- A word goes with the last phrase and progress row that hold it; u2 still holds コーヒー.
set role authenticated;
delete from public.learner_parts;
delete from public.phrases;
reset role;
do $$ begin
  if (select array_agg(id) from public.parts) is distinct from array['ja:w:コーヒー'] then
    raise exception 'deleted words stayed in the catalog';
  end if;
end $$;
delete from auth."user" where id = 'u2';
do $$ begin
  if exists (select 1 from public.parts) then raise exception 'a deleted account left its words'; end if;
end $$;

insert into public.example_phrases (target_lang, phrase_id, result) values ('it', 'b-water-please', '{}');
\echo learning companion checks passed
