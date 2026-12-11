-- Galago Release 1: financial and security hardening.
-- Apply only after the production/local migration histories have been reconciled.
-- This migration is intentionally additive and does not change customer balances.

-- A Paystack deposit may credit the wallet at most once, even if callback and
-- webhook delivery race or arrive concurrently.
create unique index if not exists ledger_entries_one_fiat_deposit_credit
  on public.ledger_entries (reference_id)
  where type = 'fund_fiat'
    and reference_type = 'fiat_deposit'
    and reference_id is not null;

-- Keep the existing RPC signature so current backend callers remain compatible.
-- The wallet balance is BIGINT; calculations must remain BIGINT as well.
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
set search_path = ''
as $function$
declare
  v_wallet public.wallets%rowtype;
  v_existing public.ledger_entries%rowtype;
  v_reference_id uuid;
  v_new_balance bigint;
begin
  if p_user_id is null or p_amount_kobo is null or p_amount_kobo <= 0 then
    return jsonb_build_object('ok', false, 'code', 'invalid_amount');
  end if;

  if p_reference_id is not null and p_reference_id <> '' then
    begin
      v_reference_id := p_reference_id::uuid;
    exception when invalid_text_representation then
      return jsonb_build_object('ok', false, 'code', 'invalid_reference_id');
    end;
  end if;

  -- Ensure the wallet exists, then serialize all credits for this user before
  -- checking the ledger. The previous implementation checked first, allowing
  -- two concurrent webhook/callback requests to both pass the dedupe check.
  insert into public.wallets (user_id, balance_kobo, currency)
  values (p_user_id, 0, 'NGN')
  on conflict (user_id) do nothing;

  select *
    into v_wallet
    from public.wallets
   where user_id = p_user_id
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'wallet_not_found');
  end if;

  select *
    into v_existing
    from public.ledger_entries
   where user_id = p_user_id
     and reference_type = p_reference_type
     and (
       (v_reference_id is not null and reference_id = v_reference_id)
       or (v_reference_id is null and p_reference_type = 'demo_credit')
       or (v_reference_id is null and reference_id is null and description = p_description)
     )
   limit 1;

  if found then
    return jsonb_build_object(
      'ok', true,
      'already_processed', true,
      'balance_kobo', v_wallet.balance_kobo
    );
  end if;

  v_new_balance := v_wallet.balance_kobo::bigint + p_amount_kobo::bigint;

  -- Keep balance mutation and ledger insertion in one subtransaction. The
  -- unique index is a final cross-wallet guard for the same fiat deposit ID.
  begin
    update public.wallets
       set balance_kobo = v_new_balance,
           updated_at = now()
     where id = v_wallet.id;

    insert into public.ledger_entries (
      wallet_id, user_id, type, amount_kobo, balance_after_kobo,
      reference_type, reference_id, description, metadata
    )
    values (
      v_wallet.id, p_user_id, p_type, p_amount_kobo, v_new_balance,
      p_reference_type, v_reference_id, p_description, coalesce(p_metadata, '{}'::jsonb)
    );
  exception when unique_violation then
    -- A concurrent request may have inserted the same fiat credit while using
    -- a different wallet lock. The failed subtransaction rolls back the balance
    -- update too, so no second credit is applied.
    select *
      into v_existing
      from public.ledger_entries
     where type = p_type
       and reference_type = p_reference_type
       and reference_id = v_reference_id
     limit 1;

    if found and v_existing.user_id = p_user_id then
      return jsonb_build_object(
        'ok', true,
        'already_processed', true,
        'balance_kobo', v_wallet.balance_kobo
      );
    end if;

    if found then
      return jsonb_build_object('ok', false, 'code', 'reference_conflict');
    end if;

    raise;
  end;

  return jsonb_build_object(
    'ok', true,
    'credited_kobo', p_amount_kobo,
    'balance_kobo', v_new_balance
  );
end;
$function$;

revoke all on function public.credit_wallet(uuid, integer, text, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.credit_wallet(uuid, integer, text, text, text, text, jsonb)
  to service_role;

-- Profile row ownership alone is insufficient: clients must not be able to
-- promote themselves, rewrite their account identity, or alter timestamps.
revoke all on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (full_name, phone, avatar_url) on table public.profiles to authenticated;

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Trigger functions do not need client EXECUTE privileges. An empty search
-- path plus fully-qualified object names prevents search_path hijacking.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name');

  insert into public.wallets (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$function$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

-- Telegram linking is a backend operation called by the trusted bot webhook.
revoke all on function public.link_telegram_account(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.link_telegram_account(text, text, text, text)
  to service_role;
