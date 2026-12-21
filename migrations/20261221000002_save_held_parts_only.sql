-- The insert policy on learner_parts refuses a word that is in none of the caller's phrases, and one
-- refused row fails the statement. A session open while a phrase is deleted still holds its words,
-- so those rows are skipped and the rest of the batch is saved.
create or replace function public.save_part_states(p_states jsonb) returns void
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
    where exists (
      select 1 from public.phrase_parts f
      join public.phrases p on p.id = f.phrase_id
      where f.part_id = e->>'part_id' and p.owner_id = (select auth.uid())
    )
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
