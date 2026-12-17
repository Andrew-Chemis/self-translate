-- Say it's meaning check counts on its own `check` kind, so it no longer drains the visitor
-- sentence pool. consume_usage, refund_usage and usage_today take the kind as an argument and
-- need no change; the table's kind check and the daily totals do.
alter table public.usage_daily drop constraint if exists usage_daily_kind_check;
alter table public.usage_daily
  add constraint usage_daily_kind_check check (kind in ('sentence', 'presign', 'example', 'check'));

create or replace function public.usage_costs_today() returns jsonb
  language sql stable
  security definer
  set search_path = ''
  as $$
    select pg_catalog.jsonb_build_object(
      'sentence', coalesce(pg_catalog.sum(count) filter (where kind = 'sentence'), 0),
      'presign', coalesce(pg_catalog.sum(count) filter (where kind = 'presign'), 0),
      'example', coalesce(pg_catalog.sum(count) filter (where kind = 'example'), 0),
      'check', coalesce(pg_catalog.sum(count) filter (where kind = 'check'), 0)
    )
    from public.usage_daily
    where day = (pg_catalog.now() at time zone 'utc')::date
  $$;
