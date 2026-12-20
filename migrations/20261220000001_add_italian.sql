-- Italian as a third target language: every check that named ja and es also allows it. The parts id
-- shape (lang:kind:surface) names no language, so it needs no change.
alter table public.phrases drop constraint phrases_target_lang_check;
alter table public.phrases
  add constraint phrases_target_lang_check check (target_lang in ('ja', 'es', 'it'));

alter table public.example_phrases drop constraint example_phrases_target_lang_check;
alter table public.example_phrases
  add constraint example_phrases_target_lang_check check (target_lang in ('ja', 'es', 'it'));

alter table public.parts drop constraint parts_lang_check;
alter table public.parts add constraint parts_lang_check check (lang in ('ja', 'es', 'it'));

alter table public.attempts drop constraint attempts_lang_check;
alter table public.attempts add constraint attempts_lang_check check (lang in ('ja', 'es', 'it'));

alter table public.proofs drop constraint proofs_lang_check;
alter table public.proofs add constraint proofs_lang_check check (lang in ('ja', 'es', 'it'));
