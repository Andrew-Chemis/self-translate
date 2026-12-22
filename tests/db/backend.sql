-- Run after stub.sql, before_rebuild.sql and every migration, as a superuser. Each block raises on a
-- failed expectation.
\set ON_ERROR_STOP on

-- The rebuild kept every row of the old schema, with its owner.
do $$ begin
  if (select array_agg(english order by english) from public.phrases) <> array['Bye', 'Hello'] then raise exception 'phrases lost'; end if;
  if (select best_match from public.phrases where owner_id = 'old1') <> 70 then raise exception 'best_match lost'; end if;
  if (select owner_id from public.phrase_parts where part_id = 'es:w:hola') <> 'old1' then raise exception 'part owner wrong'; end if;
  if (select reps from public.learner_parts where owner_id = 'old1' and lang = 'es') <> 4 then raise exception 'state lost'; end if;
  if (select seconds from public.daily_sessions) <> 400 then raise exception 'session lost'; end if;
  if (select count(phrase_id) from public.attempts where mode = 'full') <> 1 then raise exception 'attempt lost its phrase'; end if;
  if (select count(*) from public.attempts where mode = 'drill' and phrase_id is null) <> 1 then raise exception 'link to another learner kept'; end if;
  if public.usage_today('old1', 'sentence') <> 7 then raise exception 'usage lost'; end if;
  if public.example_get('es', 'b-kept') is null then raise exception 'example lost'; end if;
  if to_regnamespace('replaced') is not null then raise exception 'old tables left behind'; end if;
end $$;
delete from auth."user" where id in ('old1', 'old2');
do $$ begin
  if exists (select 1 from public.phrases) or exists (select 1 from public.phrase_parts)
    or exists (select 1 from public.learner_parts) or exists (select 1 from public.attempts)
    or exists (select 1 from public.daily_sessions)
    or exists (select 1 from public.usage_daily) then raise exception 'a deleted account left rows'; end if;
end $$;

-- What holds for the whole schema.
do $$ begin
  if exists (select 1 from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity)
    then raise exception 'a table without row level security'; end if;
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and prosecdef)
    then raise exception 'a security definer function'; end if;
  if exists (select 1 from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon', 'PUBLIC'))
    then raise exception 'signed-out visitors have a grant'; end if;
  if exists (select 1 from pg_proc p where pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute'))
    then raise exception 'signed-out visitors can call a function'; end if;
end $$;

create function pg_temp.as_user(sub text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', sub, false)
$$;

set role authenticated;
select pg_temp.as_user('u1');
insert into public.phrases (target_lang, english, natural_text, literal_text, gloss, voice_id, audio_mp3)
  values ('ja', 'Coffee please', 'コーヒーをください', 'coffee please', '[]', 'Kazuha', 'AAAA'),
    ('it', 'Where is it?', 'Dov''è?', 'where is it', '[]', 'Bianca', 'AAAA');

-- Parts link once per position; a repeat changes nothing, as the client's upsert does.
insert into public.phrase_parts (phrase_id, position, part_id)
  select id, 0, 'ja:w:コーヒー' from public.phrases where target_lang = 'ja'
  union all select id, 1, 'ja:s:こ' from public.phrases where target_lang = 'ja'
  union all select id, 0, 'it:w:dov''è' from public.phrases where target_lang = 'it';
insert into public.phrase_parts (phrase_id, position, part_id)
  select id, 0, 'ja:w:コーヒー' from public.phrases where target_lang = 'ja'
  on conflict (owner_id, phrase_id, position) do nothing;
do $$ begin
  if (select count(*) from public.phrase_parts) <> 3 then raise exception 'phrase_parts not written once'; end if;
  begin
    insert into public.phrase_parts (phrase_id, position, part_id) select id, 9, 'fr:w:café' from public.phrases limit 1;
    raise exception 'unknown language accepted';
  exception when check_violation then null; end;
end $$;

-- States and sessions upsert under the owner's own policies.
insert into public.learner_parts (part_id, due_at, reps)
  values ('ja:w:コーヒー', '2026-12-20', 1), ('ja:s:つ', '2026-12-20', 1)
  on conflict (owner_id, part_id) do update set part_id = excluded.part_id, due_at = excluded.due_at, reps = excluded.reps;
insert into public.learner_parts (part_id, due_at, reps) values ('ja:w:コーヒー', '2026-12-25', 2)
  on conflict (owner_id, part_id) do update set part_id = excluded.part_id, due_at = excluded.due_at, reps = excluded.reps;
insert into public.daily_sessions (day, planned, finished) values ('2026-12-19', 3, false)
  on conflict (owner_id, day) do update set day = excluded.day, planned = excluded.planned, finished = excluded.finished;
insert into public.daily_sessions (day, planned, finished) values ('2026-12-19', 3, true)
  on conflict (owner_id, day) do update set day = excluded.day, planned = excluded.planned, finished = excluded.finished;
do $$ begin
  if (select reps from public.learner_parts where part_id = 'ja:w:コーヒー') <> 2 then raise exception 'state not updated'; end if;
  if (select array_agg(part_id) from public.held_parts where lang = 'ja') <> array['ja:w:コーヒー'] then raise exception 'held_parts wrong'; end if;
  if not (select finished from public.daily_sessions) then raise exception 'session not updated'; end if;
end $$;

insert into public.attempts (phrase_id, lang, mode, match_percent, missed_part_ids)
  values ((select id from public.phrases where target_lang = 'ja'), 'ja', 'full', 80, '{ja:s:こ}');
insert into public.proofs (lang, week_start, scenario, turns, score, retest_at)
  values ('it', '2026-12-14', 'Asking where something is', '[{"who":"learner","text":"x"}]', 100, now());
select public.record_practice(id), public.record_match(id, 60::smallint), public.record_match(id, 40::smallint)
  from public.phrases where target_lang = 'ja';
do $$ begin
  if (select (practice_count, best_match) from public.phrases where target_lang = 'ja') <> (1, 60::smallint)
    then raise exception 'practice or match not recorded'; end if;
end $$;

-- Another learner sees none of it, cannot change it and cannot attach to it, even with the phrase's id.
select set_config('test.phrase', (select id::text from public.phrases where target_lang = 'ja'), false);
select pg_temp.as_user('u2');
do $$ declare id_u1 uuid := current_setting('test.phrase')::uuid; n integer; begin
  if exists (select 1 from public.phrases) or exists (select 1 from public.phrase_parts)
    or exists (select 1 from public.learner_parts) or exists (select 1 from public.held_parts)
    or exists (select 1 from public.attempts) or exists (select 1 from public.daily_sessions)
    or exists (select 1 from public.proofs) then raise exception 'rows leaked'; end if;
  update public.phrases set practice_again = true where id = id_u1;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'changed another learner''s phrase'; end if;
  begin
    insert into public.phrase_parts (phrase_id, position, part_id) values (id_u1, 5, 'ja:s:つ');
    raise exception 'part attached to another learner''s phrase';
  exception when foreign_key_violation then null; end;
  begin
    insert into public.attempts (phrase_id, lang, mode) values (id_u1, 'ja', 'full');
    raise exception 'attempt attached to another learner''s phrase';
  exception when foreign_key_violation then null; end;
  begin
    insert into public.learner_parts (owner_id, part_id, due_at) values ('u1', 'ja:s:て', now());
    raise exception 'wrote as another learner';
  exception when insufficient_privilege then null; end;
end $$;

-- The same word in both accounts: neither learner can tell the other has it.
insert into public.learner_parts (part_id, due_at, reps) values ('ja:w:コーヒー', '2027-01-01', 9);
select pg_temp.as_user('u1');
do $$ begin
  if (select reps from public.learner_parts where part_id = 'ja:w:コーヒー') <> 2 then raise exception 'u2 changed u1 state'; end if;
end $$;

-- Only the columns the server writes can be inserted, sizes are bounded and an owner cannot change.
do $$ begin
  begin
    insert into public.phrases (target_lang, english, natural_text, literal_text, voice_id, audio_mp3, practice_count)
      values ('es', 'x', 'x', 'x', 'Lucia', 'AAAA', 5);
    raise exception 'practice_count accepted on insert';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.phrases (target_lang, english, natural_text, literal_text, voice_id, audio_mp3)
      values ('es', 'x', 'x', 'x', repeat('x', 41), 'AAAA');
    raise exception 'long voice id accepted';
  exception when check_violation then null; end;
  begin
    insert into public.attempts (lang, mode, missed_part_ids) values ('es', 'full', array[repeat('x', 20000)]);
    raise exception 'oversized attempt accepted';
  exception when check_violation then null; end;
  begin
    update public.learner_parts set owner_id = 'u2' where part_id = 'ja:s:つ';
    raise exception 'row handed to another learner';
  exception when insufficient_privilege then null; end;
end $$;

-- History stops at 300 phrases a learner, also inside one statement.
do $$ begin
  begin
    insert into public.phrases (target_lang, english, natural_text, literal_text, voice_id, audio_mp3)
      select 'es', 'x', 'x', 'x', 'Lucia', 'AAAA' from generate_series(1, 299);
    raise exception 'more than 300 phrases accepted';
  exception when check_violation then
    if sqlerrm <> 'history is full' then raise; end if;
  end;
  insert into public.phrases (target_lang, english, natural_text, literal_text, voice_id, audio_mp3)
    select 'es', 'x', 'x', 'x', 'Lucia', 'AAAA' from generate_series(1, 298);
  begin
    insert into public.attempts (lang, mode) select 'es', 'full' from generate_series(1, 20000);
    raise exception 'more than 20000 attempts accepted';
  exception when check_violation then
    if sqlerrm <> 'history is full' then raise; end if;
  end;
end $$;

-- A deleted phrase takes its parts with it; the attempt stays without it.
delete from public.phrases;
do $$ begin
  if exists (select 1 from public.phrase_parts) then raise exception 'parts outlived their phrase'; end if;
  if (select count(*) from public.attempts where phrase_id is null) <> 1 then raise exception 'attempt lost with its phrase'; end if;
  begin
    perform public.usage_today(null, 'sentence');
    raise exception 'a learner called a server function';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- The server's functions work as service_role, without security definer.
set role service_role;
do $$ declare r jsonb; begin
  r := public.consume_usage(null, 'sentence', 5, 5, 1, true);
  if r <> '{"allowed": true}' then raise exception 'first use refused: %', r; end if;
  r := public.consume_usage(null, 'sentence', 5, 5, 1, true);
  if r->>'reason' <> 'anonymous' then raise exception 'anonymous cap: %', r; end if;
  r := public.consume_usage('u1', 'sentence', 1, 5, 1, true);
  r := public.consume_usage('u1', 'sentence', 1, 5, 1, true);
  if r->>'reason' <> 'user' then raise exception 'user cap: %', r; end if;
  r := public.consume_usage('u2', 'sentence', 5, 2, 1, true);
  if r->>'reason' <> 'total' then raise exception 'total cap: %', r; end if;
  r := public.consume_usage(null, 'example', 0, 0, 0, true);
  if r->>'reason' <> 'example' then raise exception 'example cap: %', r; end if;
  if public.usage_costs_today()->>'sentence' <> '2' then raise exception 'totals: %', public.usage_costs_today(); end if;
  perform public.refund_usage('u1', 'sentence');
  perform public.refund_usage('u1', 'sentence');
  if public.usage_today('u1', 'sentence') <> 0 then raise exception 'refund went wrong'; end if;
  perform public.example_put('it', 'b-water-please', '{}');
  perform public.example_put('it', 'b-water-please', '{"v":2}');
  if public.example_get('it', 'b-water-please')->>'v' <> '2' then raise exception 'example not replaced'; end if;
end $$;
reset role;
\echo backend checks passed
