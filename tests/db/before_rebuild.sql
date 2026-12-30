-- Rows saved under the schema of the first 16 migrations, for the rebuild to carry across.
\set ON_ERROR_STOP on
insert into auth."user" values ('old1'), ('old2');
set role authenticated;
select set_config('request.jwt.claim.sub', 'old2', false);
insert into public.phrases (target_lang, english, natural_text, literal_text, gloss, voice_id, audio_mp3)
  values ('es', 'Bye', 'Adiós', 'bye', '[]', 'Lucia', 'BBBB');
select set_config('request.jwt.claim.sub', 'old1', false);
insert into public.phrases (target_lang, english, natural_text, literal_text, gloss, voice_id, audio_mp3)
  values ('es', 'Hello', 'Hola', 'hello', '[]', 'Lucia', 'AAAA');
select public.register_phrase_parts((select id from public.phrases),
  '[{"id":"es:w:hola","lang":"es","kind":"word","surface":"hola","position":0}]'::jsonb);
select public.save_part_states('[{"part_id":"es:w:hola","stability":1.5,"difficulty":5,"due_at":"2026-12-20T00:00:00Z","reps":4,"lapses":0,"state":1,"learning_steps":0,"scheduled_days":1,"last_review_at":null}]'::jsonb);
select public.record_match((select id from public.phrases), 70::smallint);
select public.save_daily_session('2026-12-19', 3, 3, 400, true);
insert into public.attempts (phrase_id, lang, mode) values ((select id from public.phrases), 'es', 'full');
reset role;
-- The old foreign key let an attempt name another learner's phrase.
insert into public.attempts (owner_id, phrase_id, lang, mode)
  values ('old1', (select id from public.phrases where owner_id = 'old2'), 'es', 'drill');
insert into public.usage_daily (day, kind, owner_id, count) values (current_date, 'sentence', 'old1', 7);
insert into public.example_phrases (target_lang, phrase_id, result) values ('es', 'b-kept', '{"kept":true}');
