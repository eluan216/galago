-- Galago: all order + wallet money movements must go through the Next.js backend
-- (service_role). Clients (anon/authenticated) may only SELECT their own rows.

-- 1) Money RPCs: revoke client execute, grant service_role only
revoke all on function public.hold_order(uuid, uuid, integer, text, text) from public, anon, authenticated;
revoke all on function public.complete_order(uuid, uuid) from public, anon, authenticated;
revoke all on function public.release_order(uuid, uuid) from public, anon, authenticated;
revoke all on function public.credit_wallet(uuid, integer, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.settle_partial_order(uuid, uuid, integer) from public, anon, authenticated;

revoke all on function public.esim_start_purchase(uuid, uuid, text, text, text, text, text, bigint, text, numeric, numeric, bigint) from public, anon, authenticated;
revoke all on function public.esim_update_purchase(uuid, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.esim_cancel_purchase(uuid, text) from public, anon, authenticated;
revoke all on function public.esim_mark_cancel_confirmed(uuid, text) from public, anon, authenticated;

revoke all on function public.vtpass_start_purchase(uuid, uuid, text, text, text, text, text, text, text, text, bigint) from public, anon, authenticated;
revoke all on function public.vtpass_resolve_purchase(uuid, text, text, text, text, text, text) from public, anon, authenticated;

grant execute on function public.hold_order(uuid, uuid, integer, text, text) to service_role;
grant execute on function public.complete_order(uuid, uuid) to service_role;
grant execute on function public.release_order(uuid, uuid) to service_role;
grant execute on function public.credit_wallet(uuid, integer, text, text, text, text, jsonb) to service_role;
grant execute on function public.settle_partial_order(uuid, uuid, integer) to service_role;

grant execute on function public.esim_start_purchase(uuid, uuid, text, text, text, text, text, bigint, text, numeric, numeric, bigint) to service_role;
grant execute on function public.esim_update_purchase(uuid, text, text, text, text, jsonb) to service_role;
grant execute on function public.esim_cancel_purchase(uuid, text) to service_role;
grant execute on function public.esim_mark_cancel_confirmed(uuid, text) to service_role;

grant execute on function public.vtpass_start_purchase(uuid, uuid, text, text, text, text, text, text, text, text, bigint) to service_role;
grant execute on function public.vtpass_resolve_purchase(uuid, text, text, text, text, text, text) to service_role;

-- 2) Tables: clients cannot write money state directly
revoke insert, update, delete, truncate on table public.wallets from public, anon, authenticated;
revoke insert, update, delete, truncate on table public.orders from public, anon, authenticated;
revoke insert, update, delete, truncate on table public.ledger_entries from public, anon, authenticated;
revoke insert, update, delete, truncate on table public.order_events from public, anon, authenticated;
revoke insert, update, delete, truncate on table public.crypto_deposits from public, anon, authenticated;

grant select on table public.wallets to authenticated;
grant select on table public.orders to authenticated;
grant select on table public.ledger_entries to authenticated;
grant select on table public.order_events to authenticated;
grant select on table public.crypto_deposits to authenticated;

alter table public.wallets enable row level security;
alter table public.orders enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.order_events enable row level security;
alter table public.crypto_deposits enable row level security;

do $$
declare r record;
begin
  for r in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename in ('wallets','orders','ledger_entries','order_events','crypto_deposits')
      and cmd in ('INSERT','UPDATE','DELETE','ALL')
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;
