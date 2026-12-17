-- Stored examples are keyed by a stable phrase id (shared/phrases.ts), not by array position,
-- so reordering or adding sample phrases never serves another sentence's translation.
-- Rows keyed by the old index are dropped: they cannot be mapped to an id with certainty,
-- and the next visit regenerates and stores them.
drop function public.example_get(text, integer);
drop function public.example_put(text, integer, jsonb);

delete from public.example_phrases;

alter table public.example_phrases drop constraint example_phrases_pkey;
alter table public.example_phrases drop column example_index;
alter table public.example_phrases
  add column phrase_id text not null check (char_length(phrase_id) between 1 and 80);
alter table public.example_phrases add primary key (target_lang, phrase_id);

create function public.example_get(p_lang text, p_phrase_id text) returns jsonb
  language sql stable
  security definer
  set search_path = ''
  as $$
    select result from public.example_phrases
    where target_lang = p_lang and phrase_id = p_phrase_id
  $$;

create function public.example_put(p_lang text, p_phrase_id text, p_result jsonb) returns void
  language sql
  security definer
  set search_path = ''
  as $$
    insert into public.example_phrases (target_lang, phrase_id, result)
    values (p_lang, p_phrase_id, p_result)
    on conflict (target_lang, phrase_id) do update set result = excluded.result
  $$;

revoke all on function public.example_get(text, text) from public;
revoke all on function public.example_put(text, text, jsonb) from public;
grant execute on function public.example_get(text, text) to service_role;
grant execute on function public.example_put(text, text, jsonb) to service_role;
