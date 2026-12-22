-- The learning-companion loop: sounds, words and patterns ("parts") with per-learner spaced-repetition
-- state, attempts, daily sessions and weekly proofs. Style follows 20261217000005_practice_tracking.sql:
-- RLS on every table, owner-scoped policies, column-level update grants, security invoker functions
-- unless a shared table needs a narrow security definer one. Proofs keep scores only, no audio.
-- Run against PostgreSQL 16 with a stub auth schema; see docs/build-notes.md.

-- Parts: the shared catalog, e.g. 'ja:w:水', 'ja:s:つ', 'es:s:rí'. Everyone reads it; only
-- register_phrase_parts below (or the server as service_role) writes it, and never overwrites a row.
-- reading and meaning stay empty from the client path: a row is first-writer-wins for every learner,
-- so text a learner supplies must not land in it. The id already holds the surface, and the
-- learner's own phrase supplies the reading and meaning when a part is shown.
create table public.parts (
  id text primary key check (char_length(id) between 5 and 80),
  lang text not null check (lang in ('ja', 'es')),
  kind text not null check (kind in ('sound', 'word', 'pattern')),
  surface text not null check (char_length(surface) between 1 and 60),
  reading text not null default '' check (char_length(reading) <= 60),
  meaning text not null default '' check (char_length(meaning) <= 120),
  -- Filled by the server from a frequency list; no client path writes it.
  freq_rank integer check (freq_rank between 1 and 100000),
  constraint parts_id_shape check (id = lang || ':' || left(kind, 1) || ':' || surface)
);

alter table public.parts enable row level security;

create policy "parts_select_all" on public.parts
  for select to anon, authenticated using (true);

grant select on public.parts to anon, authenticated;
-- TODO(verify-gen3): confirm service_role needs (or already has) explicit table grants.
grant select, insert, update on public.parts to service_role;

-- Which parts a saved phrase holds, in order. Written only by register_phrase_parts.
create table public.phrase_parts (
  phrase_id uuid not null references public.phrases(id) on delete cascade,
  part_id text not null references public.parts(id),
  position smallint not null check (position between 0 and 400),
  primary key (phrase_id, position)
);

create index phrase_parts_part_idx on public.phrase_parts (part_id);

alter table public.phrase_parts enable row level security;

create policy "phrase_parts_select_own" on public.phrase_parts
  for select to authenticated using (
    exists (
      select 1 from public.phrases p
      where p.id = phrase_id and p.owner_id = (select auth.uid())
    )
  );

grant select on public.phrase_parts to authenticated;

-- Per-learner spaced-repetition state, the fields of an FSRS card (ts-fsrs). Phrase-level review
-- (phrases.interval_days, next_review_at) stays readable and is not replaced.
create table public.learner_parts (
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  part_id text not null references public.parts(id),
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

create index learner_parts_due_idx on public.learner_parts (owner_id, due_at);

alter table public.learner_parts enable row level security;

create policy "learner_parts_select_own" on public.learner_parts
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy "learner_parts_insert_own" on public.learner_parts
  for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "learner_parts_update_own" on public.learner_parts
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "learner_parts_delete_own" on public.learner_parts
  for delete to authenticated using ((select auth.uid()) = owner_id);

grant select, insert, delete on public.learner_parts to authenticated;
grant update (stability, difficulty, due_at, reps, lapses, state, learning_steps, scheduled_days, last_review_at)
  on public.learner_parts to authenticated;

-- Upserts the caller's part states. PostgREST's upsert would also SET the key columns, which the
-- column grant above refuses, so the client calls this instead. Security invoker: the insert and
-- update policies still scope every row to the caller, and ON CONFLICT updates only the FSRS columns.
create function public.save_part_states(p_states jsonb) returns void
  language plpgsql
  set search_path = ''
  as $$
begin
  if pg_catalog.jsonb_typeof(p_states) <> 'array' or pg_catalog.jsonb_array_length(p_states) > 400 then
    raise exception 'bad states';
  end if;
  insert into public.learner_parts
    (part_id, stability, difficulty, due_at, reps, lapses, state, learning_steps, scheduled_days, last_review_at)
    select distinct on (e->>'part_id')
      e->>'part_id', (e->>'stability')::real, (e->>'difficulty')::real, (e->>'due_at')::timestamptz,
      (e->>'reps')::integer, (e->>'lapses')::integer, (e->>'state')::smallint,
      (e->>'learning_steps')::smallint, (e->>'scheduled_days')::integer,
      (e->>'last_review_at')::timestamptz
    from pg_catalog.jsonb_array_elements(p_states) e
    order by e->>'part_id'
  on conflict (owner_id, part_id) do update set
    stability = excluded.stability,
    difficulty = excluded.difficulty,
    due_at = excluded.due_at,
    reps = excluded.reps,
    lapses = excluded.lapses,
    state = excluded.state,
    learning_steps = excluded.learning_steps,
    scheduled_days = excluded.scheduled_days,
    last_review_at = excluded.last_review_at;
end;
$$;

revoke all on function public.save_part_states(jsonb) from public;
grant execute on function public.save_part_states(jsonb) to authenticated;

-- One row per try: a full phrase, a one-sound drill, a review item or a proof turn.
create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  phrase_id uuid references public.phrases(id) on delete set null,
  lang text not null check (lang in ('ja', 'es')),
  mode text not null check (mode in ('full', 'drill', 'review', 'proof')),
  match_percent smallint check (match_percent between 0 and 100),
  missed_part_ids text[] not null default '{}' check (cardinality(missed_part_ids) <= 200),
  created_at timestamptz not null default now()
);

create index attempts_owner_created_idx on public.attempts (owner_id, created_at desc);

alter table public.attempts enable row level security;

create policy "attempts_select_own" on public.attempts
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy "attempts_insert_own" on public.attempts
  for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "attempts_delete_own" on public.attempts
  for delete to authenticated using ((select auth.uid()) = owner_id);

grant select, insert, delete on public.attempts to authenticated;

-- One row per day a session was planned; the streak counts the days with finished = true.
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
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "daily_sessions_delete_own" on public.daily_sessions
  for delete to authenticated using ((select auth.uid()) = owner_id);

grant select, insert, delete on public.daily_sessions to authenticated;
grant update (planned, done, seconds, finished) on public.daily_sessions to authenticated;

-- Saves today's session row; the same reasoning as save_part_states: the key column `day` is not
-- in the update grant, so a PostgREST upsert would be refused.
create function public.save_daily_session(
  p_day date, p_planned integer, p_done integer, p_seconds integer, p_finished boolean
) returns void
  language sql
  set search_path = ''
  as $$
    insert into public.daily_sessions (day, planned, done, seconds, finished)
      values (p_day, p_planned, p_done, p_seconds, p_finished)
    on conflict (owner_id, day) do update set
      planned = excluded.planned,
      done = excluded.done,
      seconds = excluded.seconds,
      finished = excluded.finished
  $$;

revoke all on function public.save_daily_session(date, integer, integer, integer, boolean) from public;
grant execute on function public.save_daily_session(date, integer, integer, integer, boolean) to authenticated;

-- A weekly proof: a short role-play conversation, scored. Scores and text only: the learner's
-- recordings are never stored. retest_at is when the same phrases come back (a week later).
create table public.proofs (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  lang text not null check (lang in ('ja', 'es')),
  week_start date not null,
  scenario text not null check (char_length(scenario) between 1 and 120),
  -- [{who, text, match, missed}], at most 20 turns
  turns jsonb not null default '[]'::jsonb
    check (jsonb_typeof(turns) = 'array' and jsonb_array_length(turns) <= 20 and octet_length(turns::text) < 20000),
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
create policy "proofs_delete_own" on public.proofs
  for delete to authenticated using ((select auth.uid()) = owner_id);

grant select, insert, delete on public.proofs to authenticated;

-- Registers the parts of one of the caller's own phrases. This is the only client path into the
-- shared catalog, and it is narrow: the phrase must be the caller's; each part must be a sound or a
-- word in the phrase's language; a word's surface must occur in the phrase's text or gloss (a sound
-- is checked by shape and length only, because kana and syllables are derived from readings the
-- text does not hold, such as the sounds of a katakana word); at most 400 parts per call, which
-- caps what one call can add to the catalog; an existing part is never changed; and reading and
-- meaning are not taken from the caller (see the parts table). lower() folds non-ASCII letters only
-- in a database whose ctype is not "C".
create function public.register_phrase_parts(p_phrase_id uuid, p_parts jsonb) returns void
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

revoke all on function public.register_phrase_parts(uuid, jsonb) from public;
grant execute on function public.register_phrase_parts(uuid, jsonb) to authenticated;

-- The proof role-play counts on its own `proof` kind, like `check` in 20261217000008.
alter table public.usage_daily drop constraint usage_daily_kind_check;
alter table public.usage_daily
  add constraint usage_daily_kind_check
  check (kind in ('sentence', 'presign', 'example', 'check', 'proof'));

create or replace function public.usage_costs_today() returns jsonb
  language sql stable
  security definer
  set search_path = ''
  as $$
    select pg_catalog.jsonb_build_object(
      'sentence', coalesce(pg_catalog.sum(count) filter (where kind = 'sentence'), 0),
      'presign', coalesce(pg_catalog.sum(count) filter (where kind = 'presign'), 0),
      'example', coalesce(pg_catalog.sum(count) filter (where kind = 'example'), 0),
      'check', coalesce(pg_catalog.sum(count) filter (where kind = 'check'), 0),
      'proof', coalesce(pg_catalog.sum(count) filter (where kind = 'proof'), 0)
    )
    from public.usage_daily
    where day = (pg_catalog.now() at time zone 'utc')::date
  $$;
