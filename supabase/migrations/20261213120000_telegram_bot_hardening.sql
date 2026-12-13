-- Telegram linking stays service-role only, and marketplace holds stay idempotent.
--
-- link_telegram_account revoked execute from PUBLIC in
-- 20261120140000_telegram_bot.sql. Supabase also grants execute to anon and
-- authenticated directly, and REVOKE FROM PUBLIC does not remove those grants.
-- The webhook and link-code route call this function with the service role.

revoke all on function public.link_telegram_account(text, text, text, text)
  from public, anon, authenticated;

alter function public.link_telegram_account(text, text, text, text)
  set search_path = '';

grant execute on function public.link_telegram_account(text, text, text, text)
  to service_role;

delete from public.telegram_link_tokens older
where exists (
  select 1
  from public.telegram_link_tokens newer
  where newer.user_id = older.user_id
    and (newer.created_at, newer.token_hash) > (older.created_at, older.token_hash)
);

create unique index if not exists telegram_link_tokens_user_idx
  on public.telegram_link_tokens (user_id);

create unique index if not exists orders_user_idempotency_key_uidx
  on public.orders (user_id, idempotency_key)
  where idempotency_key is not null and idempotency_key <> '';

create or replace function public.link_telegram_account(
  p_token_hash text,
  p_telegram_user_id text,
  p_chat_id text,
  p_username text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token public.telegram_link_tokens%rowtype;
  v_username text;
begin
  if p_token_hash is null
    or p_telegram_user_id is null
    or p_chat_id is null
    or p_telegram_user_id !~ '^[0-9]{1,32}$'
    or p_chat_id !~ '^[0-9]{1,32}$'
    or p_telegram_user_id <> p_chat_id
  then
    return jsonb_build_object('ok', false, 'code', 'invalid_request');
  end if;

  v_username := nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_username, '')), 32), '');

  select * into v_token
  from public.telegram_link_tokens
  where token_hash = p_token_hash
    and expires_at > pg_catalog.now()
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'invalid_or_expired');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('galago-tg:' || v_token.user_id::text, 0)
  );
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('tg-user:' || p_telegram_user_id, 0)
  );

  if exists (
    select 1 from public.telegram_accounts
    where telegram_user_id = p_telegram_user_id
      and user_id = v_token.user_id
  ) then
    update public.telegram_accounts
    set chat_id = p_chat_id,
        username = v_username,
        linked_at = pg_catalog.now()
    where user_id = v_token.user_id;
    delete from public.telegram_link_tokens where token_hash = p_token_hash;
    return jsonb_build_object('ok', true, 'code', 'already_linked_same');
  end if;

  if exists (
    select 1 from public.telegram_accounts
    where (telegram_user_id = p_telegram_user_id or chat_id = p_chat_id)
      and user_id <> v_token.user_id
  ) then
    return jsonb_build_object('ok', false, 'code', 'telegram_already_linked');
  end if;

  insert into public.telegram_accounts (user_id, telegram_user_id, chat_id, username)
  values (v_token.user_id, p_telegram_user_id, p_chat_id, v_username)
  on conflict (user_id) do update
    set telegram_user_id = excluded.telegram_user_id,
        chat_id = excluded.chat_id,
        username = excluded.username,
        linked_at = pg_catalog.now();

  delete from public.telegram_link_tokens where token_hash = p_token_hash;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.link_telegram_account(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.link_telegram_account(text, text, text, text)
  to service_role;

create or replace function public.hold_order(
  p_user_id uuid,
  p_offer_id uuid,
  p_quantity integer,
  p_target_link text,
  p_idempotency_key text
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
  v_new_balance integer;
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

  -- Fractional per-unit rate: round the total up so a sub-kobo rate can never
  -- round in the customer's favour.
  v_amount := greatest(1, ceil(v_offer.rate_kobo * p_quantity))::integer;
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
    jsonb_build_object('rate_kobo', v_offer.rate_kobo)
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

revoke all on function public.hold_order(uuid, uuid, integer, text, text)
  from public, anon, authenticated;
grant execute on function public.hold_order(uuid, uuid, integer, text, text)
  to service_role;
