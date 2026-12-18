-- Lock the signup trigger and re-assert service-role-only execute on
-- every other public SECURITY DEFINER function.
--
-- Production audit (2026-12-18), Security Advisor:
--   * public.handle_new_user() had no search_path (mutable) and EXECUTE
--     granted to PUBLIC, anon, and authenticated.
--   * It is the AFTER INSERT trigger on_auth_user_created on auth.users.
--     Signup calls it as supabase_auth_admin, not through the Data API.
--   * The body only inserts public.profiles and public.wallets. Those
--     names stay schema-qualified so search_path can be empty.
--
-- Audited and left in place (fixed search_path, EXECUTE only for the
-- owner and service_role, called from the Next.js service-role client):
--   hold_order, complete_order, release_order, settle_partial_order,
--   credit_wallet, consume_auth_attempt, link_telegram_account,
--   esim_start_purchase, esim_update_purchase, esim_cancel_purchase,
--   esim_mark_cancel_confirmed, vtpass_start_purchase,
--   vtpass_resolve_purchase.
-- Their bodies use unqualified table names, except link_telegram_account
-- which already sets search_path = ''. Pinning the others to '' would
-- break wallet, order, eSIM, and VTpass flows. The revoke below is
-- idempotent and closes a grant if one of them is recreated later.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, new.raw_user_meta_data->>'full_name');

  insert into public.wallets (user_id)
  values (new.id);

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

-- The auth service inserts auth.users as supabase_auth_admin. That role
-- needs EXECUTE so signup can fire the trigger after PUBLIC is revoked.
-- anon and authenticated stay revoked: this is not a Data API endpoint.
do $galago_auth_grant$
begin
  if exists (
    select 1 from pg_catalog.pg_roles where rolname = 'supabase_auth_admin'
  ) then
    grant execute on function public.handle_new_user() to supabase_auth_admin;
  end if;
end
$galago_auth_grant$;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

comment on function public.handle_new_user() is
  'Auth signup trigger. Creates the profile and wallet. Not callable by anon or authenticated.';

revoke all on function public.hold_order(uuid, uuid, integer, text, text) from public, anon, authenticated;
revoke all on function public.complete_order(uuid, uuid) from public, anon, authenticated;
revoke all on function public.release_order(uuid, uuid) from public, anon, authenticated;
revoke all on function public.settle_partial_order(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.credit_wallet(uuid, integer, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.consume_auth_attempt(text, integer, integer) from public, anon, authenticated;
revoke all on function public.link_telegram_account(text, text, text, text) from public, anon, authenticated;

revoke all on function public.esim_start_purchase(uuid, uuid, text, text, text, text, text, bigint, text, numeric, numeric, bigint) from public, anon, authenticated;
revoke all on function public.esim_update_purchase(uuid, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.esim_cancel_purchase(uuid, text) from public, anon, authenticated;
revoke all on function public.esim_mark_cancel_confirmed(uuid, text) from public, anon, authenticated;

revoke all on function public.vtpass_start_purchase(uuid, uuid, text, text, text, text, text, text, text, text, bigint) from public, anon, authenticated;
revoke all on function public.vtpass_resolve_purchase(uuid, text, text, text, text, text, text) from public, anon, authenticated;

grant execute on function public.hold_order(uuid, uuid, integer, text, text) to service_role;
grant execute on function public.complete_order(uuid, uuid) to service_role;
grant execute on function public.release_order(uuid, uuid) to service_role;
grant execute on function public.settle_partial_order(uuid, uuid, integer) to service_role;
grant execute on function public.credit_wallet(uuid, integer, text, text, text, text, jsonb) to service_role;
grant execute on function public.consume_auth_attempt(text, integer, integer) to service_role;
grant execute on function public.link_telegram_account(text, text, text, text) to service_role;

grant execute on function public.esim_start_purchase(uuid, uuid, text, text, text, text, text, bigint, text, numeric, numeric, bigint) to service_role;
grant execute on function public.esim_update_purchase(uuid, text, text, text, text, jsonb) to service_role;
grant execute on function public.esim_cancel_purchase(uuid, text) to service_role;
grant execute on function public.esim_mark_cancel_confirmed(uuid, text) to service_role;

grant execute on function public.vtpass_start_purchase(uuid, uuid, text, text, text, text, text, text, text, text, bigint) to service_role;
grant execute on function public.vtpass_resolve_purchase(uuid, text, text, text, text, text, text) to service_role;
