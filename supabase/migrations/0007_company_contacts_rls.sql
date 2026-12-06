-- Migration 0007: protect shared recruiter contact data (JP-034).
--
-- `public.company_contacts` holds shared company-level recruiter contact
-- information sourced from public company pages. It is NOT user-owned: there
-- is no `user_id`, and it must not be gated behind `auth.uid()`. Direct
-- database/PostgREST access by the `anon` and `authenticated` roles must be
-- denied. The application reaches this table only through its authenticated
-- API routes (`/api/companies/[id]/contacts`,
-- `/api/companies/[id]/discover-contacts`), which require a signed-in user
-- (`requireApiUser`) and connect as the table owner (`postgres`), who bypasses
-- RLS. Enabling RLS here therefore hardens direct access without changing
-- server-side behaviour.

-- Idempotent: safe to apply more than once.
alter table if exists public.company_contacts enable row level security;

-- No policies are created: RLS is default-deny for `anon` and `authenticated`.
revoke all on public.company_contacts from anon, authenticated;

-- Never grant access back to PUBLIC.
