-- Practice tracking and spaced review. The client writes these columns through the Data API
-- under RLS (src/lib/phrases.ts), so each one needs the column-level update grant that
-- migration 20261217000003 narrowed the table to.
--   practice_count  times Build up finished or Compare played
--   interval_days   review interval; 0 until the first grade, then 1 to 60
--   next_review_at  when the phrase is due again; null until the first grade
-- NOT VALID skips existing rows; new and updated rows are checked.
alter table public.phrases
  add column practice_count integer not null default 0,
  add column interval_days integer not null default 0,
  add column next_review_at timestamptz;

alter table public.phrases
  add constraint phrases_practice_count_range check (practice_count between 0 and 1000000) not valid,
  add constraint phrases_interval_days_range check (interval_days between 0 and 60) not valid;

create index phrases_owner_review_idx on public.phrases (owner_id, next_review_at)
  where next_review_at is not null;

grant update (practice_count, interval_days, next_review_at) on public.phrases to authenticated;

-- Adds one practice atomically. Runs as the caller, so RLS and the column grants above apply.
create function public.record_practice(p_id uuid) returns void
  language sql
  security invoker
  set search_path = ''
  as $$
    update public.phrases
      set practice_count = practice_count + 1, last_practiced_at = now()
      where id = p_id
  $$;

revoke all on function public.record_practice(uuid) from public;
grant execute on function public.record_practice(uuid) to authenticated;
