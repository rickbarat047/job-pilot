-- Migration 0006: auth_tokens + users.email_verified_at
--
-- Slice A of password reset / email verification (backend only). Additive and
-- backward-compatible: old code ignores the new column and table, so this
-- migration is safe to apply before the code deploy, and a code rollback does
-- not require dropping anything. There is deliberately no destructive
-- down-migration; leaving auth_tokens in place is harmless even if tokens are
-- outstanding.
--
-- Existing users are grandfathered as verified (email_verified_at =
-- created_at) because they registered before verification existed. The
-- backfill only fills NULLs, but note it would also grandfather any
-- unverified user created after Slice B if this file were ever re-applied
-- manually -- apply it once, in order, like every other migration.
--
-- auth_tokens stores only the SHA-256 hash of each token (same pattern as
-- sessions.token_hash), so a database leak yields no usable reset/verify
-- links. RLS is enabled with no policies and anon/authenticated are revoked,
-- per the 0004/0005 pattern: the trusted server-side connection bypasses RLS,
-- PostgREST clients get default-deny.

alter table public.users
  add column if not exists email_verified_at timestamptz;

update public.users
  set email_verified_at = created_at
  where email_verified_at is null;

create table if not exists public.auth_tokens (
  id text primary key,
  user_id text not null references public.users(id) on delete cascade,
  purpose text not null check (purpose in ('password_reset', 'email_verify')),
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_auth_tokens_user_purpose
  on public.auth_tokens (user_id, purpose);

-- token_hash already has a unique index from the UNIQUE constraint above.

alter table public.auth_tokens enable row level security;

revoke all on public.auth_tokens from anon, authenticated;

-- No permissive policies are created. With RLS enabled and no policy
-- granting access, anon/authenticated requests are denied by default.
-- Do NOT add auth.uid()-based policies: JobPilot does not use Supabase Auth.
