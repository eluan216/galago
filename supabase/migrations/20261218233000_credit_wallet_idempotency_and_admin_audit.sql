-- Credit wallet deposits by reference id, not by a shared description.
-- The previous check treated every "USDT deposit via TRC20" row as the same
-- payment, so a later crypto deposit could be skipped after the first one.
-- Also record admin actions such as releasing a stuck held order.

create or replace function public.credit_wallet(
  p_user_id uuid,
  p_amount_kobo integer,
  p_type text,
  p_reference_type text,
  p_reference_id text,
  p_description text,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wallet wallets%rowtype;
  v_existing ledger_entries%rowtype;
  v_new_balance integer;
  v_reference_id uuid;
begin
  if p_amount_kobo is null or p_amount_kobo <= 0 then
    return jsonb_build_object('ok', false, 'code', 'invalid_amount');
  end if;
  if p_user_id is null or p_type is null or p_reference_type is null then
    return jsonb_build_object('ok', false, 'code', 'invalid_request');
  end if;

  if p_reference_id is not null and p_reference_id <> '' then
    begin
      v_reference_id := p_reference_id::uuid;
    exception
      when invalid_text_representation then
        return jsonb_build_object('ok', false, 'code', 'invalid_request');
    end;
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(
      p_user_id::text || ':' || coalesce(p_reference_type, '') || ':' || coalesce(p_reference_id, p_type),
      0
    )
  );

  if v_reference_id is not null then
    select * into v_existing
    from ledger_entries
    where user_id = p_user_id
      and reference_type = p_reference_type
      and reference_id = v_reference_id
    limit 1;
    if found then
      return jsonb_build_object('ok', true, 'already_processed', true);
    end if;
  elsif p_reference_type = 'demo_credit' then
    select * into v_existing
    from ledger_entries
    where user_id = p_user_id
      and reference_type = 'demo_credit'
    limit 1;
    if found then
      return jsonb_build_object('ok', true, 'already_processed', true);
    end if;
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

  v_new_balance := v_wallet.balance_kobo + p_amount_kobo;
  update wallets
  set balance_kobo = v_new_balance, updated_at = now()
  where id = v_wallet.id;

  insert into ledger_entries (
    wallet_id, user_id, type, amount_kobo, balance_after_kobo,
    reference_type, reference_id, description, metadata
  )
  values (
    v_wallet.id, p_user_id, p_type, p_amount_kobo, v_new_balance,
    p_reference_type, v_reference_id, p_description, p_metadata
  );

  return jsonb_build_object(
    'ok', true,
    'credited_kobo', p_amount_kobo,
    'balance_kobo', v_new_balance
  );
exception
  when unique_violation then
    return jsonb_build_object('ok', true, 'already_processed', true);
end;
$$;

revoke all on function public.credit_wallet(uuid, integer, text, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.credit_wallet(uuid, integer, text, text, text, text, jsonb)
  to service_role;

do $$
begin
  if not exists (
    select 1
    from ledger_entries
    where reference_id is not null
      and type in ('fund_fiat', 'crypto_deposit', 'fund_crypto')
    group by user_id, reference_type, reference_id
    having count(*) > 1
  ) then
    create unique index if not exists ledger_entries_deposit_credit_uidx
      on public.ledger_entries (user_id, reference_type, reference_id)
      where reference_id is not null
        and type in ('fund_fiat', 'crypto_deposit', 'fund_crypto');
  end if;
end $$;

create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid,
  action text not null,
  target_type text,
  target_id text,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_log_created_idx
  on public.admin_audit_log (created_at desc);

alter table public.admin_audit_log enable row level security;
revoke all on table public.admin_audit_log from public, anon, authenticated;
grant select, insert on table public.admin_audit_log to service_role;

alter table public.profiles
  add column if not exists role text not null default 'user';

-- Bootstrap operator. Access still also requires this id in ADMIN_USER_IDS
-- or profiles.role = 'admin' at request time.
update public.profiles
set role = 'admin', updated_at = now()
where id = 'fa41432f-e7c1-4e61-8766-402efefae23d';
