-- Best "heard as" match for a saved phrase: the highest percentage the speech engine's
-- transcript of the user's attempt reached against the target sentence. Null until checked.
-- Anonymous users store nothing.
alter table public.phrases add column best_match smallint;

alter table public.phrases
  add constraint phrases_best_match_range check (best_match between 0 and 100);

grant update (best_match) on public.phrases to authenticated;

-- Raises best_match, never lowers it. Runs as the caller, so RLS and the column grant apply.
create function public.record_match(p_id uuid, p_percent smallint) returns void
  language sql
  security invoker
  set search_path = ''
  as $$
    update public.phrases
      set best_match = greatest(coalesce(best_match, 0), p_percent)
      where id = p_id
  $$;

revoke all on function public.record_match(uuid, smallint) from public;
grant execute on function public.record_match(uuid, smallint) to authenticated;
