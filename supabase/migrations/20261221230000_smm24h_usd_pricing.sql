
-- smm24h.com switch: USD-canonical marketplace pricing.
--
-- Additive and backward compatible:
--   * offers.rate_usd (nullable, default null). Legacy NGN offers keep it null
--     and hold_order() / settle_partial_order() keep the existing
--     "provider NGN cost + flat ₦1,000 profit" formula for them.
--   * Offers synced from smm24h.com carry rate_usd (provider USD rate per
--     1,000, or flat package price) and a pricing snapshot in
--     metadata.pricing { providerRateUsd, markupPercent, minProfitUsd, fxRate }.
--     For those offers the customer pays, in USD:
--         providerCost = package ? rate_usd : billed_qty * rate_usd / 1000
--         profit       = greatest(providerCost * markup% / 100, minProfitUsd)
--         totalNgn     = ceil((providerCost + profit) * fxRate)   (whole naira)
--     Defaults when the snapshot is missing: markup 35%, min profit $0.25,
--     fx from galago_settings.smm_fx_rate or 1600.

alter table public.offers
  add column if not exists rate_usd numeric(20, 8);

comment on column public.offers.rate_usd is
  'Provider rate in USD (per 1,000 units, or flat package price). Null for legacy NGN-priced offers.';

create or replace function public.galago_setting_numeric(
  p_key text,
  p_default numeric
)
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_raw text;
begin
  select value into v_raw from galago_settings where key = p_key limit 1;
  if v_raw is null or trim(v_raw) = '' then
    return p_default;
  end if;
  begin
    return trim(v_raw)::numeric;
  exception when others then
    return p_default;
  end;
end;
$fn$;

revoke all on function public.galago_setting_numeric(text, numeric) from public, anon, authenticated;
grant execute on function public.galago_setting_numeric(text, numeric) to service_role;

-- Customer total in kobo for a USD-priced offer/order.
create or replace function public.galago_usd_order_total_kobo(
  p_rate_usd numeric,
  p_quantity numeric,
  p_service_type text,
  p_markup_percent numeric,
  p_min_profit_usd numeric,
  p_fx_rate numeric
)
returns bigint
language plpgsql
immutable
set search_path = public
as $fn$
declare
  v_type text := lower(trim(coalesce(p_service_type, 'default')));
  v_cost numeric;
  v_profit numeric;
  v_markup numeric := coalesce(p_markup_percent, 35);
  v_min numeric := coalesce(p_min_profit_usd, 0.25);
  v_fx numeric := coalesce(p_fx_rate, 1600);
begin
  if p_rate_usd is null or p_rate_usd <= 0 or v_fx <= 0 then
    return 0;
  end if;
  if v_markup < 0 then v_markup := 35; end if;
  if v_min < 0 then v_min := 0.25; end if;

  if v_type in ('package', 'custom comments package') then
    v_cost := p_rate_usd;
  else
    if p_quantity is null or p_quantity <= 0 then
      return 0;
    end if;
    v_cost := p_quantity * p_rate_usd / 1000.0;
  end if;

  v_profit := greatest(v_cost * v_markup / 100.0, v_min);
  return (ceil((v_cost + v_profit) * v_fx - 0.0000001) * 100)::bigint;
end;
$fn$;

revoke all on function public.galago_usd_order_total_kobo(numeric, numeric, text, numeric, numeric, numeric) from public, anon, authenticated;
grant execute on function public.galago_usd_order_total_kobo(numeric, numeric, text, numeric, numeric, numeric) to service_role;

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
as $function$
declare
  v_offer offers%rowtype;
  v_wallet wallets%rowtype;
  v_order orders%rowtype;
  v_existing orders%rowtype;
  v_amount bigint;
  v_vendor bigint;
  v_profit bigint;
  v_billed integer;
  v_new_balance bigint;
  v_meta jsonb;
  v_type text;
  v_rate numeric;
  v_usd boolean := false;
  v_rate_usd numeric;
  v_markup numeric;
  v_min_profit numeric;
  v_fx numeric;
  v_cost_usd numeric;
  v_profit_usd numeric;
  v_snap jsonb;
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

  v_rate_usd := coalesce(v_offer.rate_usd, nullif(v_offer.metadata->>'provider_rate_usd', '')::numeric);
  v_usd := v_rate_usd is not null and v_rate_usd > 0;

  if v_usd then
    v_snap := coalesce(v_offer.metadata->'pricing', '{}'::jsonb);
    v_markup := coalesce(
      nullif(v_snap->>'markupPercent', '')::numeric,
      galago_setting_numeric('smm_markup_percent', 35)
    );
    v_min_profit := coalesce(
      nullif(v_snap->>'minProfitUsd', '')::numeric,
      galago_setting_numeric('smm_min_profit_usd', 0.25)
    );
    v_fx := coalesce(
      nullif(v_snap->>'fxRate', '')::numeric,
      nullif(v_offer.metadata->>'fx_rate', '')::numeric,
      galago_setting_numeric('smm_fx_rate', 1600)
    );
    if v_fx is null or v_fx <= 0 then
      v_fx := 1600;
    end if;

    if lower(trim(v_type)) in ('package', 'custom comments package') then
      v_cost_usd := v_rate_usd;
    else
      v_cost_usd := v_billed * v_rate_usd / 1000.0;
    end if;
    v_profit_usd := greatest(v_cost_usd * greatest(v_markup, 0) / 100.0, greatest(v_min_profit, 0));
    v_amount := galago_usd_order_total_kobo(v_rate_usd, v_billed, v_type, v_markup, v_min_profit, v_fx);
    v_vendor := ceil(v_cost_usd * v_fx * 100 - 0.0000001)::bigint;
    v_profit := greatest(0, v_amount - v_vendor);
  else
    v_vendor := galago_vendor_cost_kobo(v_rate, v_billed, v_type);
    v_profit := galago_order_profit_kobo();
    v_amount := v_vendor + v_profit;
  end if;

  if v_amount is null or v_amount <= 0 or (not v_usd and v_vendor <= 0) then
    return jsonb_build_object('ok', false, 'code', 'rejected');
  end if;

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
    ) || case when v_usd then jsonb_build_object(
      'pricing_model', 'usd_markup_v1',
      'provider_rate_usd', v_rate_usd,
      'fx_rate', v_fx,
      'markup_percent', v_markup,
      'min_profit_usd', v_min_profit,
      'provider_cost_usd', round(v_cost_usd, 8),
      'profit_usd', round(v_profit_usd, 6),
      'total_usd', round(v_cost_usd + v_profit_usd, 6)
    ) else '{}'::jsonb end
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
$function$;

revoke all on function public.hold_order(uuid, uuid, integer, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.hold_order(uuid, uuid, integer, text, text, jsonb)
  to service_role;

create or replace function public.settle_partial_order(p_user_id uuid, p_order_id uuid, p_delivered_qty integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_order orders%rowtype;
  v_wallet wallets%rowtype;
  v_held bigint;
  v_rate numeric;
  v_type text;
  v_profit bigint;
  v_delivered integer;
  v_vendor bigint;
  v_charge bigint;
  v_rate_usd numeric;
  v_billed numeric;
  v_delivered_billed numeric;
  v_refund integer;
  v_new_balance bigint;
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
  elsif coalesce(v_order.metadata->>'pricing_model', '') = 'usd_markup_v1'
        and coalesce(nullif(v_order.metadata->>'provider_rate_usd', '')::numeric, 0) > 0 then
    -- USD-priced order: reprice the delivered share with the snapshot taken at
    -- hold time (markup, minimum profit and FX). Profit is kept, as before.
    v_rate_usd := (v_order.metadata->>'provider_rate_usd')::numeric;
    v_billed := coalesce(nullif(v_order.metadata->>'billed_quantity', '')::numeric, v_order.quantity);
    v_delivered_billed := case
      when v_order.quantity > 0 then v_delivered::numeric * v_billed / v_order.quantity
      else v_delivered::numeric
    end;
    v_charge := least(
      v_held,
      greatest(0, galago_usd_order_total_kobo(
        v_rate_usd,
        v_delivered_billed,
        v_type,
        coalesce(nullif(v_order.metadata->>'markup_percent', '')::numeric, 35),
        coalesce(nullif(v_order.metadata->>'min_profit_usd', '')::numeric, 0.25),
        coalesce(nullif(v_order.metadata->>'fx_rate', '')::numeric, 1600)
      ))
    );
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
$function$;

revoke all on function public.settle_partial_order(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.settle_partial_order(uuid, uuid, integer) to service_role;
