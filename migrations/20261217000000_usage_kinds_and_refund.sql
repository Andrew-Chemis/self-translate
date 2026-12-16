-- Separate counters per kind of use (sentence, presign, example), a refund for failed work,
-- and a read of today's count. Replaces consume_usage from the first migration.
alter table public.usage_daily add column kind text not null default 'sentence'
  check (kind in ('sentence', 'presign', 'example'));

drop index public.usage_daily_day_owner_key;
create unique index usage_daily_day_kind_owner_key
  on public.usage_daily (day, kind, coalesce(owner_id, ''));

drop function public.consume_usage(text, integer, integer, integer, boolean);

-- Atomic cap check and increment. Rules mirror decide() in server/services/usage.ts.
create function public.consume_usage(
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
begin
  -- Serialise per day so concurrent requests cannot both pass a cap.
  perform pg_advisory_xact_lock(hashtext('usage_daily:' || v_day::text));

  select coalesce(sum(count), 0) into v_total from public.usage_daily
    where day = v_day and kind = p_kind;
  select coalesce(sum(count), 0) into v_own from public.usage_daily
    where day = v_day and kind = p_kind and owner_id is not distinct from p_owner;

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
    insert into public.usage_daily (day, kind, owner_id, count) values (v_day, p_kind, p_owner, 1)
    on conflict (day, kind, (coalesce(owner_id, ''))) do update set count = public.usage_daily.count + 1;
  end if;
  return jsonb_build_object('allowed', true);
end;
$$;

revoke all on function public.consume_usage(text, text, integer, integer, integer, boolean) from public;
grant execute on function public.consume_usage(text, text, integer, integer, integer, boolean) to service_role;

-- Gives back one use when the work it paid for failed. Never goes below zero.
create function public.refund_usage(p_owner text, p_kind text) returns void
  language plpgsql
  security definer
  set search_path = public
  as $$
declare
  v_day date := (now() at time zone 'utc')::date;
begin
  perform pg_advisory_xact_lock(hashtext('usage_daily:' || v_day::text));
  update public.usage_daily set count = count - 1
    where day = v_day and kind = p_kind and owner_id is not distinct from p_owner and count > 0;
end;
$$;

revoke all on function public.refund_usage(text, text) from public;
grant execute on function public.refund_usage(text, text) to service_role;

create function public.usage_today(p_owner text, p_kind text) returns integer
  language sql stable
  security definer
  set search_path = public
  as $$
    select coalesce(sum(count), 0)::integer from public.usage_daily
    where day = (now() at time zone 'utc')::date and kind = p_kind
      and owner_id is not distinct from p_owner
  $$;

revoke all on function public.usage_today(text, text) from public;
grant execute on function public.usage_today(text, text) to service_role;
