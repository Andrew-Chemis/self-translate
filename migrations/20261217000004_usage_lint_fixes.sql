-- Database lint fixes: a primary key and a foreign-key index for usage_daily, and a fixed
-- search_path with schema-qualified names on every security definer function.

-- usage_daily's natural key is (day, kind, owner_id) with a null owner (anonymous use) folded to ''.
-- A primary key cannot hold that expression, so a generated column carries it. owner_id stays
-- nullable and keeps its foreign key to auth."user".
alter table public.usage_daily
  add column owner_key text generated always as (coalesce(owner_id, '')) stored;

alter table public.usage_daily
  add constraint usage_daily_pkey primary key (day, kind, owner_key);

drop index public.usage_daily_day_kind_owner_key;

-- Covers the owner_id foreign key (cascade deletes from auth."user").
create index usage_daily_owner_id_idx on public.usage_daily (owner_id);

create or replace function public.whoami() returns text
  language sql stable
  set search_path = ''
  as $$ select auth.uid() $$;

create or replace function public.consume_usage(
  p_owner text,
  p_kind text,
  p_limit_user integer,
  p_limit_total integer,
  p_limit_anon integer,
  p_consume boolean
) returns jsonb
  language plpgsql
  security definer
  set search_path = ''
  as $$
declare
  v_day date := (pg_catalog.now() at time zone 'utc')::date;
  v_total integer;
  v_own integer;
  v_reason text;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('usage_daily:' || v_day::text));

  select coalesce(pg_catalog.sum(count), 0) into v_total from public.usage_daily
    where day = v_day and kind = p_kind;
  select coalesce(pg_catalog.sum(count), 0) into v_own from public.usage_daily
    where day = v_day and kind = p_kind and owner_id is not distinct from p_owner;

  if v_total >= p_limit_total then
    v_reason := 'total';
  elsif p_owner is null and v_own >= p_limit_anon then
    v_reason := 'anonymous';
  elsif p_owner is not null and v_own >= p_limit_user then
    v_reason := 'user';
  end if;

  if v_reason is not null then
    if p_kind = 'example' then v_reason := 'example'; end if;
    return pg_catalog.jsonb_build_object('allowed', false, 'reason', v_reason);
  end if;

  if p_consume then
    perform public.prune_usage_daily();
    insert into public.usage_daily (day, kind, owner_id, count) values (v_day, p_kind, p_owner, 1)
    on conflict (day, kind, owner_key) do update set count = public.usage_daily.count + 1;
  end if;
  return pg_catalog.jsonb_build_object('allowed', true);
end;
$$;

create or replace function public.refund_usage(p_owner text, p_kind text) returns void
  language plpgsql
  security definer
  set search_path = ''
  as $$
declare
  v_day date := (pg_catalog.now() at time zone 'utc')::date;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('usage_daily:' || v_day::text));
  update public.usage_daily set count = count - 1
    where day = v_day and kind = p_kind and owner_id is not distinct from p_owner and count > 0;
end;
$$;

create or replace function public.usage_today(p_owner text, p_kind text) returns integer
  language sql stable
  security definer
  set search_path = ''
  as $$
    select coalesce(pg_catalog.sum(count), 0)::integer from public.usage_daily
    where day = (pg_catalog.now() at time zone 'utc')::date and kind = p_kind
      and owner_id is not distinct from p_owner
  $$;

create or replace function public.usage_costs_today() returns jsonb
  language sql stable
  security definer
  set search_path = ''
  as $$
    select pg_catalog.jsonb_build_object(
      'sentence', coalesce(pg_catalog.sum(count) filter (where kind = 'sentence'), 0),
      'presign', coalesce(pg_catalog.sum(count) filter (where kind = 'presign'), 0),
      'example', coalesce(pg_catalog.sum(count) filter (where kind = 'example'), 0)
    )
    from public.usage_daily
    where day = (pg_catalog.now() at time zone 'utc')::date
  $$;

create or replace function public.prune_usage_daily() returns void
  language sql
  security definer
  set search_path = ''
  as $$
    delete from public.usage_daily where day < (pg_catalog.now() at time zone 'utc')::date - 30
  $$;

create or replace function public.example_get(p_lang text, p_index integer) returns jsonb
  language sql stable
  security definer
  set search_path = ''
  as $$
    select result from public.example_phrases
    where target_lang = p_lang and example_index = p_index
  $$;

create or replace function public.example_put(p_lang text, p_index integer, p_result jsonb) returns void
  language sql
  security definer
  set search_path = ''
  as $$
    insert into public.example_phrases (target_lang, example_index, result)
    values (p_lang, p_index, p_result)
    on conflict (target_lang, example_index) do update set result = excluded.result
  $$;
