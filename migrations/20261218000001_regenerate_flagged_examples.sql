-- Clears two cached Try it examples flagged by docs/sample-quality.md so the next request regenerates
-- them with the native-speaker prompt: "See you tomorrow" read back as "Let's meet tomorrow", and
-- "I wonder whether..." used a stiff written form.
delete from public.example_phrases
where target_lang = 'ja'
  and phrase_id in ('b-see-you-tomorrow', 'c-wonder-if-open');
