-- Generated example phrases, kept so a cold start does not spend the example budget again.
-- RLS on with no policies: users see nothing; only the service_role functions below touch it.
create table public.example_phrases (
  target_lang text not null check (target_lang in ('ja', 'es')),
  example_index integer not null check (example_index >= 0),
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (target_lang, example_index)
);

alter table public.example_phrases enable row level security;

create function public.example_get(p_lang text, p_index integer) returns jsonb
  language sql stable
  security definer
  set search_path = public
  as $$
    select result from public.example_phrases
    where target_lang = p_lang and example_index = p_index
  $$;

create function public.example_put(p_lang text, p_index integer, p_result jsonb) returns void
  language sql
  security definer
  set search_path = public
  as $$
    insert into public.example_phrases (target_lang, example_index, result)
    values (p_lang, p_index, p_result)
    on conflict (target_lang, example_index) do update set result = excluded.result
  $$;

revoke all on function public.example_get(text, integer) from public;
revoke all on function public.example_put(text, integer, jsonb) from public;
grant execute on function public.example_get(text, integer) to service_role;
grant execute on function public.example_put(text, integer, jsonb) to service_role;

-- Today's totals for the public Costs page; no owner ids leave the database.
create function public.usage_costs_today() returns jsonb
  language sql stable
  security definer
  set search_path = public
  as $$
    select jsonb_build_object(
      'sentence', coalesce(sum(count) filter (where kind = 'sentence'), 0),
      'presign', coalesce(sum(count) filter (where kind = 'presign'), 0),
      'example', coalesce(sum(count) filter (where kind = 'example'), 0)
    )
    from public.usage_daily
    where day = (now() at time zone 'utc')::date
  $$;

revoke all on function public.usage_costs_today() from public;
grant execute on function public.usage_costs_today() to service_role;

-- Counters older than 30 days are deleted; consume_usage calls this when it counts a use.
create function public.prune_usage_daily() returns void
  language sql
  security definer
  set search_path = public
  as $$
    delete from public.usage_daily where day < (now() at time zone 'utc')::date - 30
  $$;

revoke all on function public.prune_usage_daily() from public;
grant execute on function public.prune_usage_daily() to service_role;
grant delete on public.usage_daily to service_role;

-- Same signature and rules as before; an example kind reports 'example' for any cap it hits,
-- and a counted use prunes old rows.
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
  set search_path = public
  as $$
declare
  v_day date := (now() at time zone 'utc')::date;
  v_total integer;
  v_own integer;
  v_reason text;
begin
  perform pg_advisory_xact_lock(hashtext('usage_daily:' || v_day::text));

  select coalesce(sum(count), 0) into v_total from public.usage_daily
    where day = v_day and kind = p_kind;
  select coalesce(sum(count), 0) into v_own from public.usage_daily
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
    return jsonb_build_object('allowed', false, 'reason', v_reason);
  end if;

  if p_consume then
    perform public.prune_usage_daily();
    insert into public.usage_daily (day, kind, owner_id, count) values (v_day, p_kind, p_owner, 1)
    on conflict (day, kind, (coalesce(owner_id, ''))) do update set count = public.usage_daily.count + 1;
  end if;
  return jsonb_build_object('allowed', true);
end;
$$;
