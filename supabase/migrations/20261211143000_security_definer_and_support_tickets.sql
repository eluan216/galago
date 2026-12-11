-- Advisor hardening for SECURITY DEFINER functions, plus support tickets.
--
-- link_telegram_account(text, text, text, text) is created in
-- 20261120140000_telegram_bot.sql (security definer, search_path = '').
-- That migration revoked execute from PUBLIC only. Supabase default
-- privileges also grant execute to anon and authenticated, and REVOKE
-- FROM PUBLIC does not remove those direct grants. The webhook calls
-- this function with the service role.
--
-- handle_new_user() is the auth.users trigger created with the Supabase
-- project. Its body is not in this repo, so this migration does not
-- replace it. It pins search_path and drops client execute when the
-- zero-argument function is present. supabase_auth_admin keeps execute
-- so the signup trigger can still fire after PUBLIC is revoked.

revoke all on function public.link_telegram_account(text, text, text, text)
  from public, anon, authenticated;

alter function public.link_telegram_account(text, text, text, text)
  set search_path = '';

grant execute on function public.link_telegram_account(text, text, text, text)
  to service_role;

do $harden$
declare
  fn_args text;
begin
  select pg_get_function_identity_arguments(p.oid)
    into fn_args
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'handle_new_user'
    and pg_get_function_identity_arguments(p.oid) = ''
  limit 1;

  if fn_args is null then
    raise notice 'public.handle_new_user() was not found; skipped advisor hardening';
    return;
  end if;

  execute 'alter function public.handle_new_user() set search_path = public';
  execute 'revoke all on function public.handle_new_user() from public, anon, authenticated';

  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    execute 'grant execute on function public.handle_new_user() to supabase_auth_admin';
  end if;

  execute 'grant execute on function public.handle_new_user() to service_role';
end
$harden$;

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  email text not null check (
    char_length(email) between 3 and 320
    and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  subject text not null check (char_length(btrim(subject)) between 1 and 160),
  message text not null check (char_length(btrim(message)) between 1 and 4000),
  source text not null default 'contact' check (source in ('contact')),
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now()
);

create index if not exists support_tickets_created_at_idx
  on public.support_tickets (created_at desc);

create index if not exists support_tickets_user_id_idx
  on public.support_tickets (user_id)
  where user_id is not null;

alter table public.support_tickets enable row level security;

revoke all on table public.support_tickets from public, anon, authenticated;

-- Signed-in users can read their own tickets. Anonymous requests have a
-- null user_id, so they are visible only to the service role.
grant select on table public.support_tickets to authenticated;

drop policy if exists "Users can view own support tickets" on public.support_tickets;
create policy "Users can view own support tickets"
  on public.support_tickets
  for select
  to authenticated
  using (auth.uid() = user_id);

-- No insert, update, or delete policy. /contact writes through the
-- service role after validation and rate limiting, so the public anon
-- key cannot read or spam the table directly.
grant all on table public.support_tickets to service_role;

comment on table public.support_tickets is
  'Support requests submitted from /contact. Service role inserts them. Authenticated users can select only their own rows.';
