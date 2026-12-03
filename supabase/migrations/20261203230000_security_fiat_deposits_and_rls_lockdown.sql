-- Fiat deposits + backend-only tables RLS

create table if not exists public.fiat_deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  provider text not null default 'paystack',
  reference text not null,
  amount_kobo integer not null check (amount_kobo > 0),
  status text not null default 'pending'
    check (status in ('pending','confirmed','failed')),
  metadata jsonb not null default '{}'::jsonb,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, reference)
);

create index if not exists fiat_deposits_user_id_idx on public.fiat_deposits (user_id);

alter table public.fiat_deposits enable row level security;

drop policy if exists "Users can view own fiat deposits" on public.fiat_deposits;
create policy "Users can view own fiat deposits"
  on public.fiat_deposits for select
  to authenticated
  using (auth.uid() = user_id);

revoke all on table public.fiat_deposits from public, anon;
revoke insert, update, delete, truncate on table public.fiat_deposits from authenticated;
grant select on table public.fiat_deposits to authenticated;

alter table public.telegram_accounts enable row level security;
alter table public.telegram_chat_sessions enable row level security;
alter table public.telegram_link_tokens enable row level security;
alter table public.api_keys enable row level security;

revoke all on table public.telegram_accounts from public, anon, authenticated;
revoke all on table public.telegram_chat_sessions from public, anon, authenticated;
revoke all on table public.telegram_link_tokens from public, anon, authenticated;

revoke insert, update, delete, truncate on table public.api_keys from public, anon, authenticated;
grant select on table public.api_keys to authenticated;

drop policy if exists "Users can view own api keys" on public.api_keys;
create policy "Users can view own api keys"
  on public.api_keys for select
  to authenticated
  using (auth.uid() = user_id);
