-- Daily usage counters for the caps. owner_id is null for anonymous try-it use.
-- Written only by the API server, signed as service_role.
create table public.usage_daily (
  day date not null,
  owner_id text references auth."user"(id) on delete cascade,
  count integer not null default 0 check (count >= 0)
);

create unique index usage_daily_day_owner_key
  on public.usage_daily (day, coalesce(owner_id, ''));

-- RLS on with no policies: anon and authenticated see nothing; service_role bypasses RLS.
alter table public.usage_daily enable row level security;

-- TODO(verify-gen3): confirm service_role needs (or already has) explicit table grants.
grant select, insert, update on public.usage_daily to service_role;

-- Atomic cap check and increment. Rules mirror decide() in server/services/usage.ts.
create function public.consume_usage(
  p_owner text,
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
begin
  -- Serialise per day so concurrent requests cannot both pass a cap.
  perform pg_advisory_xact_lock(hashtext('usage_daily:' || v_day::text));

  select coalesce(sum(count), 0) into v_total from public.usage_daily where day = v_day;
  select coalesce(sum(count), 0) into v_own from public.usage_daily
    where day = v_day and owner_id is not distinct from p_owner;

  if v_total >= p_limit_total then
    return jsonb_build_object('allowed', false, 'reason', 'total');
  end if;
  if p_owner is null and v_own >= p_limit_anon then
    return jsonb_build_object('allowed', false, 'reason', 'anonymous');
  end if;
  if p_owner is not null and v_own >= p_limit_user then
    return jsonb_build_object('allowed', false, 'reason', 'user');
  end if;

  if p_consume then
    insert into public.usage_daily (day, owner_id, count) values (v_day, p_owner, 1)
    on conflict (day, (coalesce(owner_id, ''))) do update set count = public.usage_daily.count + 1;
  end if;
  return jsonb_build_object('allowed', true);
end;
$$;

revoke all on function public.consume_usage(text, integer, integer, integer, boolean) from public;
grant execute on function public.consume_usage(text, integer, integer, integer, boolean) to service_role;
