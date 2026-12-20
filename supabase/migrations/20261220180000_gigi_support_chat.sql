-- Gigi support chat: sessions and messages for the Gigi assistant.
-- Applied to project uqqxtdrjjvmzfqoycpdt.
-- All access goes through the server-side service-role client in /api/chat.

create table if not exists public.support_sessions (
  id uuid primary key default gen_random_uuid(),
  session_token text not null,
  user_id uuid references auth.users(id) on delete set null,
  user_email text,
  user_name text,
  page_path text,
  status text not null default 'open' check (status in ('open', 'escalated', 'resolved')),
  needs_human boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.support_sessions(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  sender text not null default 'user' check (sender in ('user', 'gigi', 'grok_bot', 'admin')),
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists support_sessions_user_id_idx on public.support_sessions (user_id);
create index if not exists support_sessions_updated_at_idx on public.support_sessions (updated_at desc);
create index if not exists support_messages_session_created_idx on public.support_messages (session_id, created_at asc);

alter table public.support_sessions enable row level security;
alter table public.support_messages enable row level security;

-- No policies: only the service role touches these tables.
revoke all on table public.support_sessions from public, anon, authenticated;
revoke all on table public.support_messages from public, anon, authenticated;
