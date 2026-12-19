-- Marketplace pricing, engagement metadata, and silent per-order profit.
--
-- Provider catalogue rates are NGN. hold_order() charges:
--   per-thousand types: ceil(billed_qty * rate_ngn * 100 / 1000) + profit
--   Package / Custom Comments Package: ceil(rate_ngn * 100) + profit
-- Profit defaults to 100000 kobo (₦1,000) and is stored in galago_settings.
-- Users never receive vendor cost or profit as labelled fields.

alter table public.offers
  add column if not exists service_type text not null default 'Default';

alter table public.offers
  add column if not exists refill boolean not null default false;

alter table public.offers
  add column if not exists cancel boolean not null default false;

alter table public.offers
  add column if not exists dripfeed boolean not null default false;

alter table public.offers
  add column if not exists rate_ngn numeric(16, 6);

create table if not exists public.galago_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.galago_settings enable row level security;
revoke all on table public.galago_settings from public, anon, authenticated;

insert into public.galago_settings (key, value)
values ('order_profit_kobo', '100000')
on conflict (key) do nothing;

create table if not exists public.provider_balance_alerts (
  id boolean primary key default true check (id),
  balance numeric(16, 4),
  currency text,
  low boolean not null default false,
  checked_at timestamptz not null default now(),
  note text
);

alter table public.provider_balance_alerts enable row level security;
revoke all on table public.provider_balance_alerts from public, anon, authenticated;

-- Users may browse the catalogue, but not vendor cost columns or raw metadata.
revoke all on table public.offers from public, anon;
revoke select on table public.offers from authenticated;
grant select (
  id,
  service_id,
  name,
  min_qty,
  max_qty,
  quality_tier,
  is_active,
  service_type,
  refill,
  cancel,
  dripfeed
) on table public.offers to authenticated;

create or replace function public.galago_order_profit_kobo()
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_raw text;
  v_value integer;
begin
  select value into v_raw
  from galago_settings
  where key = 'order_profit_kobo'
  limit 1;
  v_value := coalesce(nullif(v_raw, '')::integer, 100000);
  if v_value < 0 then
    return 100000;
  end if;
  return v_value;
end;
$$;

revoke all on function public.galago_order_profit_kobo() from public, anon, authenticated;
grant execute on function public.galago_order_profit_kobo() to service_role;

create or replace function public.galago_vendor_cost_kobo(
  p_rate_ngn numeric,
  p_quantity integer,
  p_service_type text
)
returns integer
language plpgsql
immutable
as $$
declare
  v_type text := lower(trim(coalesce(p_service_type, 'default')));
begin
  if p_rate_ngn is null or p_rate_ngn <= 0 then
    return 0;
  end if;
  if v_type in ('package', 'custom comments package') then
    return greatest(1, ceil(p_rate_ngn * 100))::integer;
  end if;
  if p_quantity is null or p_quantity < 1 then
    return 0;
  end if;
  return greatest(1, ceil(p_quantity * p_rate_ngn * 100 / 1000.0))::integer;
end;
$$;

revoke all on function public.galago_vendor_cost_kobo(numeric, integer, text) from public, anon, authenticated;
grant execute on function public.galago_vendor_cost_kobo(numeric, integer, text) to service_role;

drop function if exists public.hold_order(uuid, uuid, integer, text, text);

create or replace function public.hold_order(
  p_user_id uuid,
  p_offer_id uuid,
  p_quantity integer,
  p_target_link text,
  p_idempotency_key text,
  p_order_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_offer offers%rowtype;
  v_wallet wallets%rowtype;
  v_order orders%rowtype;
  v_existing orders%rowtype;
  v_amount integer;
  v_vendor integer;
  v_profit integer;
  v_billed integer;
  v_new_balance integer;
  v_meta jsonb;
  v_type text;
  v_rate numeric;
begin
  if p_quantity < 1 or p_idempotency_key is null or p_idempotency_key = '' then
    return jsonb_build_object('ok', false, 'code', 'invalid_request');
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(p_user_id::text || ':' || p_idempotency_key, 0)
  );

  select * into v_existing
  from orders
  where idempotency_key = p_idempotency_key
    and user_id = p_user_id
  limit 1;
  if found then
    return jsonb_build_object(
      'ok', true,
      'order_id', v_existing.id,
      'status', v_existing.status,
      'amount_kobo', v_existing.amount_kobo,
      'idempotent', true
    );
  end if;

  select * into v_offer
  from offers
  where id = p_offer_id and is_active = true
  limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'offer_not_found');
  end if;
  if p_quantity < v_offer.min_qty or p_quantity > v_offer.max_qty then
    return jsonb_build_object(
      'ok', false,
      'code', 'invalid_quantity',
      'min_qty', v_offer.min_qty,
      'max_qty', v_offer.max_qty
    );
  end if;

  v_meta := coalesce(p_order_metadata, '{}'::jsonb);
  v_billed := coalesce(nullif(v_meta->>'billed_quantity', '')::integer, p_quantity);
  if v_billed < 1 then
    return jsonb_build_object('ok', false, 'code', 'invalid_request');
  end if;

  v_type := coalesce(nullif(v_offer.service_type, ''), v_offer.metadata->>'service_type', 'Default');
  v_rate := coalesce(v_offer.rate_ngn, nullif(v_offer.metadata->>'rate_ngn', '')::numeric);
  v_vendor := galago_vendor_cost_kobo(v_rate, v_billed, v_type);
  if v_vendor <= 0 then
    return jsonb_build_object('ok', false, 'code', 'rejected');
  end if;
  v_profit := galago_order_profit_kobo();
  v_amount := v_vendor + v_profit;

  select * into v_wallet
  from wallets
  where user_id = p_user_id
  for update;
  if not found then
    insert into wallets (user_id, balance_kobo, currency)
    values (p_user_id, 0, 'NGN')
    returning * into v_wallet;
  end if;
  if v_wallet.balance_kobo < v_amount then
    return jsonb_build_object(
      'ok', false,
      'code', 'insufficient_balance',
      'need_kobo', v_amount,
      'balance_kobo', v_wallet.balance_kobo
    );
  end if;

  v_new_balance := v_wallet.balance_kobo - v_amount;
  update wallets
  set balance_kobo = v_new_balance, updated_at = now()
  where id = v_wallet.id;

  insert into orders (
    user_id, offer_id, quantity, target_link, status, amount_kobo,
    held_amount_kobo, idempotency_key, metadata
  )
  values (
    p_user_id, p_offer_id, p_quantity, p_target_link, 'held', v_amount,
    v_amount, p_idempotency_key,
    v_meta || jsonb_build_object(
      'rate_ngn', v_rate,
      'service_type', v_type,
      'billed_quantity', v_billed,
      'vendor_cost_kobo', v_vendor,
      'profit_kobo', v_profit,
      'rate_kobo', v_offer.rate_kobo
    )
  )
  returning * into v_order;

  insert into ledger_entries (
    wallet_id, user_id, type, amount_kobo, balance_after_kobo,
    reference_type, reference_id, description
  )
  values (
    v_wallet.id, p_user_id, 'hold', -v_amount, v_new_balance,
    'order', v_order.id, 'Hold for order ' || left(v_order.id::text, 8)
  );

  insert into order_events (order_id, status, note)
  values (v_order.id, 'held', 'Funds held. Awaiting delivery / mark complete.');

  return jsonb_build_object(
    'ok', true,
    'order_id', v_order.id,
    'status', v_order.status,
    'amount_kobo', v_amount,
    'balance_after_kobo', v_new_balance
  );
exception
  when unique_violation then
    select * into v_existing
    from orders
    where idempotency_key = p_idempotency_key
      and user_id = p_user_id
    limit 1;
    if found then
      return jsonb_build_object(
        'ok', true,
        'order_id', v_existing.id,
        'status', v_existing.status,
        'amount_kobo', v_existing.amount_kobo,
        'idempotent', true
      );
    end if;
    raise;
end;
$$;

revoke all on function public.hold_order(uuid, uuid, integer, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.hold_order(uuid, uuid, integer, text, text, jsonb)
  to service_role;

create or replace function public.settle_partial_order(
  p_user_id uuid,
  p_order_id uuid,
  p_delivered_qty integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order orders%rowtype;
  v_wallet wallets%rowtype;
  v_held integer;
  v_rate numeric;
  v_type text;
  v_profit integer;
  v_delivered integer;
  v_vendor integer;
  v_charge integer;
  v_refund integer;
  v_new_balance integer;
begin
  select * into v_order
  from orders
  where id = p_order_id and user_id = p_user_id
  for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'order_not_found');
  end if;
  if v_order.status not in ('held', 'processing', 'partial') then
    return jsonb_build_object('ok', true, 'status', v_order.status, 'already_processed', true);
  end if;

  v_delivered := least(greatest(coalesce(p_delivered_qty, 0), 0), v_order.quantity);
  v_held := coalesce(v_order.held_amount_kobo, v_order.amount_kobo, 0);
  v_rate := coalesce(
    nullif(v_order.metadata->>'rate_ngn', '')::numeric,
    0
  );
  v_type := coalesce(v_order.metadata->>'service_type', 'Default');
  v_profit := coalesce(
    nullif(v_order.metadata->>'profit_kobo', '')::integer,
    galago_order_profit_kobo()
  );

  if v_delivered <= 0 then
    v_charge := 0;
  elsif v_delivered >= v_order.quantity then
    v_charge := v_held;
  elsif v_rate > 0 then
    v_vendor := galago_vendor_cost_kobo(v_rate, v_delivered, v_type);
    v_charge := least(v_held, greatest(0, v_vendor + v_profit));
  else
    -- Legacy orders priced per unit before the NGN + flat-profit change.
    v_charge := least(
      v_held,
      greatest(1, ceil(coalesce((v_order.metadata->>'rate_kobo')::numeric, 0) * v_delivered))::integer
    );
  end if;
  v_refund := greatest(0, v_held - v_charge);

  select * into v_wallet
  from wallets
  where user_id = p_user_id
  for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'wallet_not_found');
  end if;

  v_new_balance := v_wallet.balance_kobo;
  if v_refund > 0 then
    v_new_balance := v_wallet.balance_kobo + v_refund;
    update wallets
    set balance_kobo = v_new_balance, updated_at = now()
    where id = v_wallet.id;

    insert into ledger_entries (
      wallet_id, user_id, type, amount_kobo, balance_after_kobo,
      reference_type, reference_id, description
    )
    values (
      v_wallet.id, p_user_id, 'refund', v_refund, v_new_balance,
      'order', v_order.id,
      'Partial refund for order ' || left(v_order.id::text, 8) ||
        ' (' || v_delivered || ' of ' || v_order.quantity || ' delivered)'
    );
  end if;

  insert into ledger_entries (
    wallet_id, user_id, type, amount_kobo, balance_after_kobo,
    reference_type, reference_id, description
  )
  values (
    v_wallet.id, p_user_id, 'settle', 0, v_new_balance,
    'order', v_order.id, 'Settled order ' || left(v_order.id::text, 8)
  );

  update orders
  set status = 'completed',
      delivered_qty = v_delivered,
      held_amount_kobo = 0,
      metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
        'partial', v_delivered < v_order.quantity,
        'delivered_qty', v_delivered,
        'settled_kobo', v_charge,
        'refunded_kobo', v_refund
      ),
      updated_at = now()
  where id = v_order.id;

  insert into order_events (order_id, status, note)
  values (
    v_order.id,
    'completed',
    'Partial delivery: ' || v_delivered || ' of ' || v_order.quantity ||
      ' delivered'
  );

  return jsonb_build_object(
    'ok', true,
    'status', 'completed',
    'delivered_qty', v_delivered,
    'ordered_qty', v_order.quantity,
    'charged_kobo', v_charge,
    'refunded_kobo', v_refund,
    'balance_after_kobo', v_new_balance
  );
end;
$$;

revoke all on function public.settle_partial_order(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.settle_partial_order(uuid, uuid, integer) to service_role;
