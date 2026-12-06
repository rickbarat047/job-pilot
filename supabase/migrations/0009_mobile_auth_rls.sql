-- Migration 0009: default-deny RLS for mobile authentication tables.
--
-- The application reaches these tables only through authenticated API routes
-- that connect as the table owner (`postgres`). Direct PostgREST/database
-- access by `anon` and `authenticated` must be denied. No policies are
-- created, so RLS is default-deny for those roles.
-- Idempotent: safe to apply more than once.

alter table if exists public.mobile_device_sessions enable row level security;
alter table if exists public.mobile_tokens enable row level security;

revoke all on public.mobile_device_sessions from anon, authenticated;
revoke all on public.mobile_tokens from anon, authenticated;
