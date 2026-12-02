# Database bootstrap and migration readiness (JP-033)

This documents the verified state on branch `jp-025-027-cloud-worker-reliability`.

## SQLite / PostgreSQL parity

`supabase/migrations/0001_schema.sql` creates `public.app_meta (key text primary key, value text not null)`.
`src/lib/schema.ts` now creates the same table in SQLite (`CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`) near the other metadata/system tables. A fresh in-memory SQLite database built only from `SCHEMA_SQL` therefore supports the bootstrap/cron code that reads and writes `app_meta`. No existing database file or prior migration is required.

`src/lib/schema-app-meta.test.ts` proves the column contract, CRUD and primary-key/NOT NULL behaviour on a brand-new in-memory database (3/3 tests).

## `company_reviews` dependency

`company_reviews` existed in SQLite `SCHEMA_SQL` but was missing from migration 0001, while `0005_rls_hardening.sql` enabled RLS and revoked roles on it. E2E previously created the table manually twice, hiding the drift.

`0005_rls_hardening.sql` now creates the table itself, before RLS/revokes:

- `CREATE TABLE IF NOT EXISTS public.company_reviews (...)` matching `src/lib/schema.ts` columns/types/defaults/constraints.
- `CREATE INDEX IF NOT EXISTS idx_company_reviews_company ...`.
- Default-deny RLS and REVOKEs remain; no user-facing bypass policy.
- The statement is repeat-safe and preserves an existing table/data.

`.github/workflows/e2e.yml` no longer contains manual `company_reviews` DDL in the migration-provisioning step or the RLS probe. Migrations 0001–0006 run in order; the disposable Postgres job still creates local Supabase compatibility fixtures and keeps the outbox and RLS assertions.

## `company_contacts` RLS protection (JP-034)

`public.company_contacts` holds shared company-level recruiter contact information sourced from public company pages. It is **not** user-owned: there is no `user_id` column, and it must **not** be gated behind `auth.uid()`. Direct database/PostgREST access by the `anon` and `authenticated` roles must be denied. The application reaches this table only through its authenticated API routes (`/api/companies/[id]/contacts`, `/api/companies/[id]/discover-contacts`), which require a signed-in user (`requireApiUser`) and connect as the table owner (`postgres`), who bypasses RLS. Enabling RLS here therefore hardens direct access without changing server-side behaviour.

Migration `0007_company_contacts_rls.sql`:

- Enables RLS on `public.company_contacts` (`CREATE TABLE IF NOT EXISTS` is not needed; the table exists from 0001).
- Revokes `ALL` on `public.company_contacts` from both `anon` and `authenticated`.
- Creates **no** user-facing policies and does **not** `FORCE ROW LEVEL SECURITY`.
- Never grants access back to `PUBLIC`.
- Idempotent: safe to apply more than once.

Migration readiness preflight (`src/lib/migration-readiness.ts`) verifies before 0007 that `anon`, `authenticated` and `public.company_contacts` exist. It is read-only and never creates fake roles or auth objects.

The E2E workflow applies migration 0007 after 0006, and `src/lib/rls-validation.test.ts` verifies on a disposable PostgreSQL database that `anon` and `authenticated` are denied SELECT/INSERT/UPDATE/DELETE on `company_contacts`, that RLS is enabled, and that privileged server-side access still works.

## Supabase Auth prerequisites and setup preflight

Production/compatible Supabase databases must already provide:

- roles `anon` and `authenticated`;
- schema `auth`;
- zero-arg callable `auth.uid()` (0002 RLS policies use `auth.uid()::text`);
- for 0005: `anon`, `authenticated`, `public.users`, `public.companies`, `public.company_career_pages`, `public.worker_status` and `public.app_meta` only — `public.company_reviews` is created by 0005 itself and is intentionally not a preflight prerequisite;
- for 0006: `public.automation_tasks` for the outbox foreign key.

`scripts/setup-supabase.js` calls `verifyMigrationPrerequisites(client, file)` before each dependent migration. The helper in `src/lib/migration-readiness.ts` performs **read-only catalog checks** and fails closed with sanitized errors naming only the missing prerequisite. It never prints credentials, connection strings or certificate content. It does **not** create fake roles, fake `auth.uid()` or any auth objects on a real database. TLS configuration from JP-031 is unchanged (strict CA/hostname validation).

`src/lib/migration-readiness.test.ts` covers missing `anon`, missing `authenticated`, missing `auth` schema, missing `auth.uid()`, missing relations before 0005, missing `automation_tasks` before 0006, a successful full fixture, clear pre-migration failure, no fake object creation and no secret disclosure (16/16 tests).

## Why CI creates local compatibility fixtures

The disposable Postgres service in `.github/workflows/e2e.yml` is not Supabase. It creates `anon`/`authenticated` roles, an `auth` schema and a stub `auth.uid()` **only in that ephemeral CI database** so 0002/0004 RLS policies can be applied. This is never done on production Supabase and is not a production workaround.

## Fresh verification

### SQLite
Use the in-memory `SCHEMA_SQL` tests (`src/lib/schema-app-meta.test.ts`, plus cron/bootstrap tests). They build a brand-new database from `SCHEMA_SQL` and do not depend on a file or earlier migrations.

### PostgreSQL
On a disposable local Postgres (no production):

1. Create an empty database.
2. Create local-only Supabase compatibility fixtures: roles `anon`, `authenticated`; schema `auth`; zero-arg `auth.uid()` returning uuid/text.
3. Apply migrations 0001 → 0007 in order with `psql -v ON_ERROR_STOP=1`.
4. Verify `app_meta`, `company_reviews`, `company_contacts`, `worker_dispatch_outbox` exist and RLS is enabled on protected tables.
5. Run `RLS_TEST_DATABASE_URL=postgres://.../fresh-db npm test -- src/lib/rls-validation.test.ts`.

This was performed on local PG 17.12: all migrations applied cleanly, 38 tables had RLS enabled (including `company_contacts`), and the RLS validation suite passed 16/16. No production Supabase was contacted.
