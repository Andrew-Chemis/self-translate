-- The whole backend schema in one file, rebuilt with AWS's aws-amplify skill. It replaces the
-- tables, policies and functions of the 16 migrations before it, which stay as they are because an
-- applied migration is never edited. Existing rows are copied across.
--
-- Rules it follows:
--   * every learner table has an owner, a grant, row level security and one owner policy per operation
--   * a row that points at a phrase carries the owner in the foreign key, so it can only be the owner's
--   * no function is security definer: learners act under their policies, and the server's functions
--     run as service_role, which has the grants it needs
--   * every table a learner writes has a row limit: a full free-plan database pauses the backend for everyone

-- 1. Set the old tables aside. Dropping their trigger functions first keeps the copy free of triggers.

drop function public.limit_saved_phrases() cascade;
drop function public.prune_parts() cascade;
drop function public.register_phrase_parts(uuid, jsonb);
drop function public.save_part_states(jsonb);
drop function public.save_daily_session(date, integer, integer, integer, boolean);
drop function public.record_practice(uuid);
drop function public.record_match(uuid, smallint);
drop function public.consume_usage(text, text, integer, integer, integer, boolean);
drop function public.refund_usage(text, text);
drop function public.usage_today(text, text);
drop function public.usage_costs_today();
drop function public.prune_usage_daily();
drop function public.example_get(text, text);
drop function public.example_put(text, text, jsonb);
drop function public.whoami();

create schema replaced;
alter table public.phrases set schema replaced;
alter table public.parts set schema replaced;
alter table public.phrase_parts set schema replaced;
alter table public.learner_parts set schema replaced;
alter table public.attempts set schema replaced;
alter table public.daily_sessions set schema replaced;
alter table public.proofs set schema replaced;
alter table public.usage_daily set schema replaced;
alter table public.example_phrases set schema replaced;

-- 2. Saved phrases.

create table public.phrases (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  target_lang text not null check (target_lang in ('ja', 'es', 'it')),
  english text not null check (char_length(english) between 1 and 300),
  -- "natural" is a reserved word in PostgreSQL, hence the suffix
  natural_text text not null check (char_length(natural_text) <= 600),
  literal_text text not null check (char_length(literal_text) <= 1200),
  gloss jsonb not null default '[]'::jsonb
    check (jsonb_typeof(gloss) = 'array' and jsonb_array_length(gloss) <= 100
      and octet_length(gloss::text) < 100000),
  -- {"words": [...], "chunks": [...], "estimated": bool}; null when the speech engine gave no marks
  timings jsonb check (octet_length(timings::text) < 100000),
  voice_id text not null check (char_length(voice_id) <= 40),
  -- base64 MP3, roughly 30 KB; the history list never selects it
  audio_mp3 text not null check (octet_length(audio_mp3) < 200000),
  practice_again boolean not null default false,
  practice_count integer not null default 0 check (practice_count between 0 and 1000000),
  -- the best "heard as" percentage; null until checked
  best_match smallint check (best_match between 0 and 100),
  -- 0 until the first grade, then 1 to 60
  interval_days integer not null default 0 check (interval_days between 0 and 60),
  next_review_at timestamptz,
  last_practiced_at timestamptz,
  created_at timestamptz not null default now(),
  -- the target of the owner-carrying foreign keys below
  unique (owner_id, id)
);

create index phrases_owner_created_idx on public.phrases (owner_id, created_at desc);
create index phrases_owner_review_idx on public.phrases (owner_id, next_review_at)
  where next_review_at is not null;

alter table public.phrases enable row level security;
create policy "phrases_select_own" on public.phrases
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy "phrases_insert_own" on public.phrases
  for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "phrases_update_own" on public.phrases
  for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "phrases_delete_own" on public.phrases
  for delete to authenticated using ((select auth.uid()) = owner_id);

grant select, delete on public.phrases to authenticated;
grant insert (target_lang, english, natural_text, literal_text, gloss, timings, voice_id, audio_mp3)
  on public.phrases to authenticated;
grant update (practice_again, practice_count, best_match, interval_days, next_review_at, last_practiced_at)
  on public.phrases to authenticated;

-- 3. The words and sounds a phrase holds. An id is <lang>:<s|w|p>:<surface>, such as ja:w:水, and says
--    all there is to say about the part, so there is no catalog and nothing is shared between learners.

create table public.phrase_parts (
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  phrase_id uuid not null,
  position smallint not null check (position between 0 and 400),
  part_id text not null check (char_length(part_id) between 6 and 80 and part_id ~ '^(ja|es|it):[swp]:'),
  primary key (owner_id, phrase_id, position),
  foreign key (owner_id, phrase_id) references public.phrases (owner_id, id) on delete cascade
);

create index phrase_parts_owner_part_idx on public.phrase_parts (owner_id, part_id);

alter table public.phrase_parts enable row level security;
create policy "phrase_parts_select_own" on public.phrase_parts
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy "phrase_parts_insert_own" on public.phrase_parts
  for insert to authenticated with check ((select auth.uid()) = owner_id);

grant select, insert on public.phrase_parts to authenticated;

-- 4. Per-learner spaced-repetition state: the fields of an FSRS card (ts-fsrs).

create table public.learner_parts (
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  part_id text not null check (char_length(part_id) between 6 and 80 and part_id ~ '^(ja|es|it):[swp]:'),
  lang text not null generated always as (left(part_id, 2)) stored,
  stability real not null default 0 check (stability between 0 and 100000),
  difficulty real not null default 0 check (difficulty between 0 and 10),
  due_at timestamptz not null,
  reps integer not null default 0 check (reps between 0 and 1000000),
  lapses integer not null default 0 check (lapses between 0 and 1000000),
  -- 0 new, 1 learning, 2 review, 3 relearning
  state smallint not null default 0 check (state between 0 and 3),
  learning_steps smallint not null default 0 check (learning_steps between 0 and 20),
  scheduled_days integer not null default 0 check (scheduled_days between 0 and 36500),
  last_review_at timestamptz,
  primary key (owner_id, part_id)
);

create index learner_parts_due_idx on public.learner_parts (owner_id, lang, due_at);

alter table public.learner_parts enable row level security;
create policy "learner_parts_select_own" on public.learner_parts
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy "learner_parts_insert_own" on public.learner_parts
  for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "learner_parts_update_own" on public.learner_parts
  for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);

grant select, insert, update on public.learner_parts to authenticated;

-- The parts that a saved phrase still holds, so each can be reviewed inside a word.
create view public.held_parts with (security_invoker = true) as
  select l.part_id, l.lang, l.due_at
  from public.learner_parts l
  where exists (
    select 1 from public.phrase_parts f
    where f.owner_id = l.owner_id and f.part_id = l.part_id
  );

grant select on public.held_parts to authenticated;

-- 5. One row per try: a full phrase, a one-sound drill, a review item or a proof turn.

create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  phrase_id uuid,
  lang text not null check (lang in ('ja', 'es', 'it')),
  mode text not null check (mode in ('full', 'drill', 'review', 'proof')),
  match_percent smallint check (match_percent between 0 and 100),
  missed_part_ids text[] not null default '{}'
    check (cardinality(missed_part_ids) <= 200 and octet_length(missed_part_ids::text) < 20000),
  created_at timestamptz not null default now(),
  foreign key (owner_id, phrase_id) references public.phrases (owner_id, id)
    on delete set null (phrase_id)
);

create index attempts_owner_created_idx on public.attempts (owner_id, created_at desc);
create index attempts_owner_phrase_idx on public.attempts (owner_id, phrase_id);

alter table public.attempts enable row level security;
create policy "attempts_select_own" on public.attempts
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy "attempts_insert_own" on public.attempts
  for insert to authenticated with check ((select auth.uid()) = owner_id);

grant select, insert on public.attempts to authenticated;

-- 6. One row per day a session was planned; the streak counts the days with finished = true.

create table public.daily_sessions (
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  day date not null,
  planned smallint not null default 0 check (planned between 0 and 100),
  done smallint not null default 0 check (done between 0 and 100),
  seconds integer not null default 0 check (seconds between 0 and 86400),
  finished boolean not null default false,
  primary key (owner_id, day)
);

alter table public.daily_sessions enable row level security;
create policy "daily_sessions_select_own" on public.daily_sessions
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy "daily_sessions_insert_own" on public.daily_sessions
  for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "daily_sessions_update_own" on public.daily_sessions
  for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);

grant select, insert, update on public.daily_sessions to authenticated;

-- 7. A weekly proof: a short role-play, scored. Scores and text only; recordings are never stored.

create table public.proofs (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  lang text not null check (lang in ('ja', 'es', 'it')),
  week_start date not null,
  scenario text not null check (char_length(scenario) between 1 and 120),
  -- [{who, text, match, missed}], at most 20 turns
  turns jsonb not null default '[]'::jsonb
    check (jsonb_typeof(turns) = 'array' and jsonb_array_length(turns) <= 20
      and octet_length(turns::text) < 20000),
  score smallint not null check (score between 0 and 100),
  retest_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index proofs_owner_created_idx on public.proofs (owner_id, created_at desc);

alter table public.proofs enable row level security;
create policy "proofs_select_own" on public.proofs
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy "proofs_insert_own" on public.proofs
  for insert to authenticated with check ((select auth.uid()) = owner_id);

grant select, insert on public.proofs to authenticated;

-- 8. Server-only tables. Row level security with no policy and no grant keeps learners out;
--    service_role, which only the server can sign as, bypasses it.

-- owner_id is null for anonymous use; owner_key folds that to '' because a primary key takes no null.
create table public.usage_daily (
  day date not null,
  kind text not null check (kind in ('sentence', 'presign', 'example', 'check', 'proof')),
  owner_id text references auth."user"(id) on delete cascade,
  owner_key text not null generated always as (coalesce(owner_id, '')) stored,
  count integer not null default 0 check (count >= 0),
  primary key (day, kind, owner_key)
);

create index usage_daily_owner_id_idx on public.usage_daily (owner_id);

alter table public.usage_daily enable row level security;
grant select, insert, update, delete on public.usage_daily to service_role;

-- Generated sample phrases, kept so a cold start does not spend the example budget again.
create table public.example_phrases (
  target_lang text not null check (target_lang in ('ja', 'es', 'it')),
  phrase_id text not null check (char_length(phrase_id) between 1 and 80),
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (target_lang, phrase_id)
);

alter table public.example_phrases enable row level security;
grant select, insert, update on public.example_phrases to service_role;

-- 9. Copy the rows, then drop the old tables. A phrase_parts row takes its phrase's owner.

insert into public.phrases (id, owner_id, target_lang, english, natural_text, literal_text, gloss, timings,
    voice_id, audio_mp3, practice_again, practice_count, best_match, interval_days, next_review_at,
    last_practiced_at, created_at)
  select id, owner_id, target_lang, english, natural_text, literal_text, gloss, timings,
    voice_id, audio_mp3, practice_again, practice_count, best_match, interval_days, next_review_at,
    last_practiced_at, created_at
  from replaced.phrases;

insert into public.phrase_parts (owner_id, phrase_id, position, part_id)
  select p.owner_id, f.phrase_id, f.position, f.part_id
  from replaced.phrase_parts f join replaced.phrases p on p.id = f.phrase_id;

insert into public.learner_parts (owner_id, part_id, stability, difficulty, due_at, reps, lapses, state,
    learning_steps, scheduled_days, last_review_at)
  select owner_id, part_id, stability, difficulty, due_at, reps, lapses, state,
    learning_steps, scheduled_days, last_review_at
  from replaced.learner_parts;

-- An old attempt could name another learner's phrase; that link is not carried over.
insert into public.attempts (id, owner_id, phrase_id, lang, mode, match_percent, missed_part_ids, created_at)
  select a.id, a.owner_id, p.id, a.lang, a.mode, a.match_percent, a.missed_part_ids, a.created_at
  from replaced.attempts a
  left join replaced.phrases p on p.id = a.phrase_id and p.owner_id = a.owner_id;

insert into public.daily_sessions (owner_id, day, planned, done, seconds, finished)
  select owner_id, day, planned, done, seconds, finished from replaced.daily_sessions;

insert into public.proofs (id, owner_id, lang, week_start, scenario, turns, score, retest_at, created_at)
  select id, owner_id, lang, week_start, scenario, turns, score, retest_at, created_at
  from replaced.proofs;

insert into public.usage_daily (day, kind, owner_id, count)
  select day, kind, owner_id, count from replaced.usage_daily;

insert into public.example_phrases (target_lang, phrase_id, result, created_at)
  select target_lang, phrase_id, result, created_at from replaced.example_phrases;

drop schema replaced cascade;

-- 10. Row limits for the tables a learner can write through the Data API. The count runs as the
--     caller, so it sees the caller's rows only; the lock stops parallel requests from each counting
--     the same rows.

create function public.limit_rows() returns trigger
  language plpgsql
  set search_path = ''
  as $$
declare
  v_owner text := auth.uid();
  v_count bigint;
begin
  if v_owner is null then
    return null;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(tg_table_name || ':' || v_owner, 0));
  execute pg_catalog.format('select count(*) from public.%I where owner_id = $1', tg_table_name)
    into v_count using v_owner;
  if v_count > tg_argv[0]::bigint then
    raise exception 'history is full' using errcode = 'check_violation';
  end if;
  return null;
end;
$$;

revoke all on function public.limit_rows() from public;

create trigger phrases_limit after insert on public.phrases
  for each statement execute function public.limit_rows(300);
create trigger learner_parts_limit after insert on public.learner_parts
  for each statement execute function public.limit_rows(20000);
create trigger attempts_limit after insert on public.attempts
  for each statement execute function public.limit_rows(20000);
create trigger daily_sessions_limit after insert on public.daily_sessions
  for each statement execute function public.limit_rows(4000);
create trigger proofs_limit after insert on public.proofs
  for each statement execute function public.limit_rows(1000);

-- 11. Functions a learner calls. Each runs as the caller, under the policies above.

-- Lets the API server validate a forwarded JWT and learn the caller's id in one call.
create function public.whoami() returns text
  language sql stable
  set search_path = ''
  as $$ select auth.uid() $$;

create function public.record_practice(p_id uuid) returns void
  language sql
  set search_path = ''
  as $$
    update public.phrases
      set practice_count = practice_count + 1, last_practiced_at = now()
      where id = p_id
  $$;

-- Raises best_match, never lowers it.
create function public.record_match(p_id uuid, p_percent smallint) returns void
  language sql
  set search_path = ''
  as $$
    update public.phrases
      set best_match = greatest(coalesce(best_match, 0), p_percent)
      where id = p_id
  $$;

revoke all on function public.whoami() from public;
revoke all on function public.record_practice(uuid) from public;
revoke all on function public.record_match(uuid, smallint) from public;
grant execute on function public.whoami() to authenticated;
grant execute on function public.record_practice(uuid) to authenticated;
grant execute on function public.record_match(uuid, smallint) to authenticated;

-- 12. Functions the server calls as service_role.

-- Atomic cap check and increment. Rules mirror decide() in server/services/usage.ts. A counted use
-- also deletes counters older than 30 days.
create function public.consume_usage(
  p_owner text,
  p_kind text,
  p_limit_user integer,
  p_limit_total integer,
  p_limit_anon integer,
  p_consume boolean
) returns jsonb
  language plpgsql
  set search_path = ''
  as $$
declare
  v_day date := (now() at time zone 'utc')::date;
  v_total integer;
  v_own integer;
  v_reason text;
begin
  -- Serialise per day so concurrent requests cannot both pass a cap.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('usage_daily:' || v_day::text));

  select coalesce(sum(count), 0), coalesce(sum(count) filter (where owner_id is not distinct from p_owner), 0)
    into v_total, v_own
    from public.usage_daily where day = v_day and kind = p_kind;

  if v_total >= p_limit_total then
    v_reason := 'total';
  elsif p_owner is null and v_own >= p_limit_anon then
    v_reason := 'anonymous';
  elsif p_owner is not null and v_own >= p_limit_user then
    v_reason := 'user';
  end if;

  if v_reason is not null then
    return jsonb_build_object('allowed', false,
      'reason', case when p_kind = 'example' then 'example' else v_reason end);
  end if;

  if p_consume then
    delete from public.usage_daily where day < v_day - 30;
    insert into public.usage_daily (day, kind, owner_id, count) values (v_day, p_kind, p_owner, 1)
      on conflict (day, kind, owner_key) do update set count = public.usage_daily.count + 1;
  end if;
  return jsonb_build_object('allowed', true);
end;
$$;

-- Gives back one use when the work it paid for failed. Never goes below zero.
create function public.refund_usage(p_owner text, p_kind text) returns void
  language sql
  set search_path = ''
  as $$
    update public.usage_daily set count = count - 1
      where day = (now() at time zone 'utc')::date and kind = p_kind
        and owner_id is not distinct from p_owner and count > 0
  $$;

create function public.usage_today(p_owner text, p_kind text) returns integer
  language sql stable
  set search_path = ''
  as $$
    select coalesce(sum(count), 0)::integer from public.usage_daily
    where day = (now() at time zone 'utc')::date and kind = p_kind
      and owner_id is not distinct from p_owner
  $$;

-- Today's totals per kind for the public Costs page; no owner id leaves the database.
create function public.usage_costs_today() returns jsonb
  language sql stable
  set search_path = ''
  as $$
    select coalesce(jsonb_object_agg(kind, total), '{}'::jsonb) from (
      select kind, sum(count) as total from public.usage_daily
      where day = (now() at time zone 'utc')::date
      group by kind
    ) t
  $$;

create function public.example_get(p_lang text, p_phrase_id text) returns jsonb
  language sql stable
  set search_path = ''
  as $$
    select result from public.example_phrases
    where target_lang = p_lang and phrase_id = p_phrase_id
  $$;

create function public.example_put(p_lang text, p_phrase_id text, p_result jsonb) returns void
  language sql
  set search_path = ''
  as $$
    insert into public.example_phrases (target_lang, phrase_id, result)
    values (p_lang, p_phrase_id, p_result)
    on conflict (target_lang, phrase_id) do update set result = excluded.result
  $$;

revoke all on function public.consume_usage(text, text, integer, integer, integer, boolean) from public;
revoke all on function public.refund_usage(text, text) from public;
revoke all on function public.usage_today(text, text) from public;
revoke all on function public.usage_costs_today() from public;
revoke all on function public.example_get(text, text) from public;
revoke all on function public.example_put(text, text, jsonb) from public;
grant execute on function public.consume_usage(text, text, integer, integer, integer, boolean) to service_role;
grant execute on function public.refund_usage(text, text) to service_role;
grant execute on function public.usage_today(text, text) to service_role;
grant execute on function public.usage_costs_today() to service_role;
grant execute on function public.example_get(text, text) to service_role;
grant execute on function public.example_put(text, text, jsonb) to service_role;
