-- Additive migration: TextVerified US Number / SMS Verifications
-- Keep unapplied on live Supabase until PR is merged and live rollout is approved.

-- 1) Extend ledger_entries type constraint with verification hold/settle/release entries
alter table public.ledger_entries
  drop constraint if exists ledger_entries_type_check;

alter table public.ledger_entries
  add constraint ledger_entries_type_check
  check (
    type = any (
      array[
        'fund_fiat',
        'fund_crypto',
        'hold',
        'settle',
        'release',
        'refund',
        'fee',
        'adjustment',
        'crypto_deposit',
        'vtpass_purchase',
        'vtpass_refund',
        'esim_purchase',
        'esim_refund',
        'verification_hold',
        'verification_settle',
        'verification_release'
      ]::text[]
    )
  );

-- 2) number_verifications table
create table if not exists public.number_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key uuid not null,
  provider text not null default 'textverified',
  provider_verification_id text unique,
  is_mock boolean not null default false,
  service_name text not null,
  service_label text not null,
  capability text not null default 'sms'
    check (capability in ('sms', 'voice', 'smsAndVoiceCombo')),
  phone_number text,
  never_refundable boolean not null default false,
  provider_cost_usd numeric(12, 4) not null check (provider_cost_usd > 0),
  customer_usd numeric(12, 4) not null check (customer_usd > 0),
  fx_rate_ngn_per_usd numeric(14, 4) not null check (fx_rate_ngn_per_usd > 0),
  markup_percent numeric(6, 2) not null check (markup_percent >= 0),
  charge_kobo bigint not null check (charge_kobo > 0),
  held_kobo bigint not null default 0 check (held_kobo >= 0),
  status text not null default 'pending'
    check (status in ('pending', 'active', 'completed', 'cancelled', 'reported', 'expired', 'failed')),
  provider_state text,
  sms_code text,
  sms_content text,
  sms_from text,
  sms_received_at timestamptz,
  provider_error text,
  expires_at timestamptz,
  settled_at timestamptz,
  released_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, idempotency_key)
);

create index if not exists number_verifications_user_created_idx
  on public.number_verifications (user_id, created_at desc);

create index if not exists number_verifications_provider_id_idx
  on public.number_verifications (provider_verification_id)
  where provider_verification_id is not null;

alter table public.number_verifications enable row level security;

drop policy if exists "Users can view their number verifications"
  on public.number_verifications;
create policy "Users can view their number verifications"
  on public.number_verifications
  for select
  using (auth.uid() = user_id);

revoke insert, update, delete, truncate on table public.number_verifications
  from public, anon, authenticated;
grant select on table public.number_verifications to authenticated;
grant all on table public.number_verifications to service_role;

-- 3) Atomic wallet hold RPC
create or replace function public.verification_hold_funds(
  p_user_id uuid,
  p_idempotency_key uuid,
  p_service_name text,
  p_service_label text,
  p_capability text,
  p_never_refundable boolean,
  p_is_mock boolean,
  p_provider_cost_usd numeric,
  p_customer_usd numeric,
  p_fx_rate_ngn_per_usd numeric,
  p_markup_percent numeric,
  p_charge_kobo bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing number_verifications%rowtype;
  v_wallet wallets%rowtype;
  v_row number_verifications%rowtype;
  v_new_balance bigint;
begin
  if p_user_id is null
    or p_idempotency_key is null
    or p_service_name is null
    or btrim(p_service_name) = ''
    or p_service_label is null
    or btrim(p_service_label) = ''
    or p_capability not in ('sms', 'voice', 'smsAndVoiceCombo')
    or p_provider_cost_usd is null
    or p_provider_cost_usd <= 0
    or p_customer_usd is null
    or p_customer_usd <= 0
    or p_fx_rate_ngn_per_usd is null
    or p_fx_rate_ngn_per_usd <= 0
    or p_markup_percent is null
    or p_markup_percent < 0
    or p_charge_kobo is null
    or p_charge_kobo <= 0
  then
    return jsonb_build_object('ok', false, 'code', 'invalid_request');
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('tv:' || p_user_id::text || ':' || p_idempotency_key::text, 0)
  );

  select * into v_existing
  from number_verifications
  where user_id = p_user_id and idempotency_key = p_idempotency_key
  limit 1;

  if found then
    return jsonb_build_object(
      'ok', true,
      'created', false,
      'verification', to_jsonb(v_existing)
    );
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

  if v_wallet.balance_kobo < p_charge_kobo then
    return jsonb_build_object(
      'ok', false,
      'code', 'insufficient_balance',
      'need_kobo', p_charge_kobo,
      'balance_kobo', v_wallet.balance_kobo
    );
  end if;

  v_new_balance := v_wallet.balance_kobo - p_charge_kobo;
  update wallets
  set balance_kobo = v_new_balance, updated_at = now()
  where id = v_wallet.id;

  insert into number_verifications (
    user_id,
    idempotency_key,
    provider,
    is_mock,
    service_name,
    service_label,
    capability,
    never_refundable,
    provider_cost_usd,
    customer_usd,
    fx_rate_ngn_per_usd,
    markup_percent,
    charge_kobo,
    held_kobo,
    status
  )
  values (
    p_user_id,
    p_idempotency_key,
    'textverified',
    coalesce(p_is_mock, false),
    btrim(p_service_name),
    btrim(p_service_label),
    p_capability,
    coalesce(p_never_refundable, false),
    p_provider_cost_usd,
    p_customer_usd,
    p_fx_rate_ngn_per_usd,
    p_markup_percent,
    p_charge_kobo,
    p_charge_kobo,
    'pending'
  )
  returning * into v_row;

  insert into ledger_entries (
    wallet_id,
    user_id,
    type,
    amount_kobo,
    balance_after_kobo,
    reference_type,
    reference_id,
    description
  )
  values (
    v_wallet.id,
    p_user_id,
    'verification_hold',
    -p_charge_kobo,
    v_new_balance,
    'number_verification',
    v_row.id,
    'Hold for US verification (' || btrim(p_service_label) || ')'
  );

  return jsonb_build_object(
    'ok', true,
    'created', true,
    'verification', to_jsonb(v_row),
    'balance_after_kobo', v_new_balance
  );
end;
$$;

-- 4) Activate verification after TextVerified issues the US number
create or replace function public.verification_activate(
  p_verification_id uuid,
  p_provider_verification_id text,
  p_phone_number text,
  p_provider_state text,
  p_expires_at timestamptz,
  p_actual_provider_cost_usd numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row number_verifications%rowtype;
begin
  select * into v_row
  from number_verifications
  where id = p_verification_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  if v_row.status not in ('pending', 'active') then
    return jsonb_build_object(
      'ok', true,
      'already_processed', true,
      'verification', to_jsonb(v_row)
    );
  end if;

  update number_verifications
  set
    provider_verification_id = coalesce(nullif(btrim(p_provider_verification_id), ''), provider_verification_id),
    phone_number = coalesce(nullif(btrim(p_phone_number), ''), phone_number),
    provider_state = coalesce(nullif(btrim(p_provider_state), ''), provider_state),
    expires_at = coalesce(p_expires_at, expires_at),
    provider_cost_usd = case
      when p_actual_provider_cost_usd is not null and p_actual_provider_cost_usd > 0
      then p_actual_provider_cost_usd
      else provider_cost_usd
    end,
    status = 'active',
    updated_at = now()
  where id = v_row.id
  returning * into v_row;

  return jsonb_build_object('ok', true, 'verification', to_jsonb(v_row));
end;
$$;

-- 5) Idempotent settle RPC when SMS OTP arrives
create or replace function public.verification_settle(
  p_verification_id uuid,
  p_sms_code text,
  p_sms_content text,
  p_sms_from text,
  p_sms_received_at timestamptz,
  p_provider_state text default 'verificationCompleted'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row number_verifications%rowtype;
  v_wallet wallets%rowtype;
begin
  select * into v_row
  from number_verifications
  where id = p_verification_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  if v_row.status = 'completed' then
    -- Allow backfilling sms_code/sms_content if webhook arrived after state flip
    if v_row.sms_code is null and p_sms_code is not null then
      update number_verifications
      set
        sms_code = p_sms_code,
        sms_content = coalesce(p_sms_content, sms_content),
        sms_from = coalesce(p_sms_from, sms_from),
        sms_received_at = coalesce(p_sms_received_at, sms_received_at, now()),
        updated_at = now()
      where id = v_row.id
      returning * into v_row;
    end if;
    return jsonb_build_object(
      'ok', true,
      'already_processed', true,
      'verification', to_jsonb(v_row)
    );
  end if;

  if v_row.status not in ('pending', 'active') then
    return jsonb_build_object(
      'ok', true,
      'already_processed', true,
      'verification', to_jsonb(v_row)
    );
  end if;

  update number_verifications
  set
    status = 'completed',
    held_kobo = 0,
    provider_state = coalesce(nullif(btrim(p_provider_state), ''), 'verificationCompleted'),
    sms_code = coalesce(p_sms_code, sms_code),
    sms_content = coalesce(p_sms_content, sms_content),
    sms_from = coalesce(p_sms_from, sms_from),
    sms_received_at = coalesce(p_sms_received_at, now()),
    settled_at = now(),
    updated_at = now()
  where id = v_row.id
  returning * into v_row;

  select * into v_wallet
  from wallets
  where user_id = v_row.user_id
  for update;

  if found then
    insert into ledger_entries (
      wallet_id,
      user_id,
      type,
      amount_kobo,
      balance_after_kobo,
      reference_type,
      reference_id,
      description
    )
    values (
      v_wallet.id,
      v_row.user_id,
      'verification_settle',
      0,
      v_wallet.balance_kobo,
      'number_verification',
      v_row.id,
      'Settled US verification (' || v_row.service_label || ')'
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'already_processed', false,
    'verification', to_jsonb(v_row)
  );
end;
$$;

-- 6) Idempotent release/refund RPC on cancel, report, expiry, or provider creation failure
create or replace function public.verification_release(
  p_verification_id uuid,
  p_new_status text,
  p_provider_state text default null,
  p_provider_error text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row number_verifications%rowtype;
  v_wallet wallets%rowtype;
  v_should_refund boolean;
  v_refund_kobo bigint := 0;
  v_new_balance bigint;
begin
  if p_new_status not in ('cancelled', 'reported', 'expired', 'failed') then
    return jsonb_build_object('ok', false, 'code', 'invalid_status');
  end if;

  select * into v_row
  from number_verifications
  where id = p_verification_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  if v_row.status not in ('pending', 'active') then
    return jsonb_build_object(
      'ok', true,
      'already_processed', true,
      'refunded', false,
      'verification', to_jsonb(v_row)
    );
  end if;

  -- Provider creation failure before number assignment always refunds.
  -- Otherwise respect TextVerified's neverRefundable flag.
  v_should_refund := (v_row.held_kobo > 0) and (p_new_status = 'failed' or not v_row.never_refundable);

  select * into v_wallet
  from wallets
  where user_id = v_row.user_id
  for update;

  if v_should_refund and found then
    v_refund_kobo := v_row.held_kobo;
    v_new_balance := v_wallet.balance_kobo + v_refund_kobo;
    update wallets
    set balance_kobo = v_new_balance, updated_at = now()
    where id = v_wallet.id;

    update number_verifications
    set
      status = p_new_status,
      held_kobo = 0,
      provider_state = coalesce(nullif(btrim(p_provider_state), ''), provider_state),
      provider_error = coalesce(p_provider_error, provider_error),
      released_at = now(),
      updated_at = now()
    where id = v_row.id
    returning * into v_row;

    insert into ledger_entries (
      wallet_id,
      user_id,
      type,
      amount_kobo,
      balance_after_kobo,
      reference_type,
      reference_id,
      description
    )
    values (
      v_wallet.id,
      v_row.user_id,
      'verification_release',
      v_refund_kobo,
      v_new_balance,
      'number_verification',
      v_row.id,
      'Released hold for US verification (' || v_row.service_label || ' - ' || p_new_status || ')'
    );

    return jsonb_build_object(
      'ok', true,
      'already_processed', false,
      'refunded', true,
      'refund_kobo', v_refund_kobo,
      'balance_after_kobo', v_new_balance,
      'verification', to_jsonb(v_row)
    );
  end if;

  -- Non-refundable service: finalize hold without crediting wallet back.
  update number_verifications
  set
    status = p_new_status,
    held_kobo = 0,
    provider_state = coalesce(nullif(btrim(p_provider_state), ''), provider_state),
    provider_error = coalesce(p_provider_error, provider_error),
    settled_at = now(),
    updated_at = now()
  where id = v_row.id
  returning * into v_row;

  if found then
    insert into ledger_entries (
      wallet_id,
      user_id,
      type,
      amount_kobo,
      balance_after_kobo,
      reference_type,
      reference_id,
      description
    )
    values (
      v_wallet.id,
      v_row.user_id,
      'verification_settle',
      0,
      v_wallet.balance_kobo,
      'number_verification',
      v_row.id,
      'Non-refundable US verification finalized (' || v_row.service_label || ' - ' || p_new_status || ')'
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'already_processed', false,
    'refunded', false,
    'refund_kobo', 0,
    'verification', to_jsonb(v_row)
  );
end;
$$;

-- 7) Lock down all new SECURITY DEFINER RPCs to service_role only
revoke all on function public.verification_hold_funds(uuid, uuid, text, text, text, boolean, boolean, numeric, numeric, numeric, numeric, bigint)
  from public, anon, authenticated;
revoke all on function public.verification_activate(uuid, text, text, text, timestamptz, numeric)
  from public, anon, authenticated;
revoke all on function public.verification_settle(uuid, text, text, text, timestamptz, text)
  from public, anon, authenticated;
revoke all on function public.verification_release(uuid, text, text, text)
  from public, anon, authenticated;

grant execute on function public.verification_hold_funds(uuid, uuid, text, text, text, boolean, boolean, numeric, numeric, numeric, numeric, bigint)
  to service_role;
grant execute on function public.verification_activate(uuid, text, text, text, timestamptz, numeric)
  to service_role;
grant execute on function public.verification_settle(uuid, text, text, text, timestamptz, text)
  to service_role;
grant execute on function public.verification_release(uuid, text, text, text)
  to service_role;
