-- Size limits on what a signed-in user can store, and an update grant narrowed to the two
-- columns the client writes (setPracticeAgain and markPracticed in src/lib/phrases.ts).
-- NOT VALID skips rows already stored; new and updated rows are checked.
alter table public.phrases
  add constraint phrases_natural_text_len check (char_length(natural_text) <= 600) not valid,
  add constraint phrases_literal_text_len check (char_length(literal_text) <= 600) not valid,
  add constraint phrases_audio_mp3_size check (octet_length(audio_mp3) < 200000) not valid,
  add constraint phrases_gloss_len check (jsonb_typeof(gloss) = 'array' and jsonb_array_length(gloss) <= 100) not valid,
  add constraint phrases_timings_size check (timings is null or octet_length(timings::text) < 100000) not valid;

revoke update on public.phrases from authenticated;
grant update (practice_again, last_practiced_at) on public.phrases to authenticated;
