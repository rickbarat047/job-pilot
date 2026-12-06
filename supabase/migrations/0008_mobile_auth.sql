-- Migration 0008: native mobile authentication (JP-ANDROID-NATIVE-002).
--
-- Adds device sessions and hashed opaque tokens for the native Android client.
-- Browser cookie sessions in `public.sessions` are unchanged.
-- Idempotent: safe to run multiple times.

create table if not exists public.mobile_device_sessions (
  id text primary key,
  user_id text not null references public.users(id) on delete cascade,
  device_name text not null default 'Android device',
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);

create index if not exists idx_mobile_device_sessions_user
  on public.mobile_device_sessions (user_id, revoked_at);

create table if not exists public.mobile_tokens (
  id text primary key,
  session_id text not null references public.mobile_device_sessions(id) on delete cascade,
  user_id text not null references public.users(id) on delete cascade,
  kind text not null check (kind in ('access', 'refresh')),
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  replaced_by text
);

create index if not exists idx_mobile_tokens_session
  on public.mobile_tokens (session_id);
create index if not exists idx_mobile_tokens_user
  on public.mobile_tokens (user_id);
