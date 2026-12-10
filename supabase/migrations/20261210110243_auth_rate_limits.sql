-- Durable rate limit counters for sign-in and sign-up.
-- Applied to project uqqxtdrjjvmzfqoycpdt as version 20261210110243.

create table if not exists public.auth_rate_limits (
  key text primary key,
  count integer not null default 0,
  window_start timestamptz not null default now()
);

alter table public.auth_rate_limits enable row level security;

-- No policies: only the service role touches this table.
revoke all on table public.auth_rate_limits from anon, authenticated;

create or replace function public.consume_auth_attempt(
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
returns table (allowed boolean, retry_after integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_count integer;
  v_start timestamptz;
begin
  insert into public.auth_rate_limits as t (key, count, window_start)
  values (p_key, 1, v_now)
  on conflict (key) do update
    set count = case
          when t.window_start <= v_now - make_interval(secs => p_window_seconds) then 1
          else t.count + 1
        end,
        window_start = case
          when t.window_start <= v_now - make_interval(secs => p_window_seconds) then v_now
          else t.window_start
        end
  returning t.count, t.window_start into v_count, v_start;

  delete from public.auth_rate_limits
  where window_start < v_now - interval '1 day';

  if v_count > p_limit then
    return query select false,
      greatest(1, ceil(extract(epoch from (v_start + make_interval(secs => p_window_seconds) - v_now)))::integer);
  end if;
  return query select true, 0;
end;
$$;

revoke all on function public.consume_auth_attempt(text, integer, integer)
  from public, anon, authenticated;

grant execute on function public.consume_auth_attempt(text, integer, integer)
  to service_role;
