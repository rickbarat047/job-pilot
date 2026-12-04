---
name: Supabase & PostgreSQL (JobPilot)
description: Use for database work in JobPilot AI - dual SQLite/Postgres provider, migrations, RLS default-deny, Supabase Storage, transactions, cascade deletes, and TLS.
---

# Supabase & PostgreSQL — JobPilot AI

## Dual provider
`src/lib/db.ts` resolves the provider at runtime:
- `DATABASE_URL` or `POSTGRES_URL` → Postgres; **production refuses SQLite** (throws if neither URL is set).
- Local default: SQLite via `node:sqlite` at `DATABASE_PATH` (default `./data/jobpilot.db`) with `PRAGMA foreign_keys = ON`, `busy_timeout = 5000`, WAL.
- SQL uses `?` placeholders; `toPgPlaceholders()` converts them to `$n` while preserving literals, identifiers, dollar-quoted strings and comments. Prefer this helper over hand-written dialect branches.

## Transactions and migrations
- Use `transaction(fn)` for multi-statement invariants: Postgres uses `BEGIN`/`COMMIT`/`ROLLBACK` with `client.release()`; SQLite uses `BEGIN IMMEDIATE`. Do not mix ad-hoc `run()` calls when a transaction is required.
- Schema sources must stay in sync: `src/lib/schema.ts` (SQLite bootstrap) and `supabase/migrations/0001_schema.sql` (Postgres). `src/lib/schema-consistency.test.ts` guards this.
- Adding a user-owned table requires `REFERENCES users(id) ON DELETE CASCADE` in BOTH schemas; account deletion hard-deletes the user row and relies on the cascade.
- Production Postgres TLS fails closed: `postgresTlsConfig()` requires a readable CA (`DATABASE_CA_CERT_PATH`/`POSTGRES_CA_CERT_PATH`), rejects `DATABASE_SSL=false`, and strips `sslmode`/`ssl*` URL params so they cannot downgrade the explicit config. Never weaken this for convenience.

## RLS
- Migrations: `0002_rls.sql`, `0004_push_subscriptions_rls.sql`, `0005_rls_hardening.sql`, `0006_worker_dispatch_outbox.sql`, `0007_company_contacts_rls.sql`.
- Privileged tables (`users`, `company_career_pages`, `worker_status`, `app_meta`, `company_reviews`, `company_contacts`) are RLS-enabled and `revoke all ... from anon, authenticated`, with **no permissive policies**. The application uses a service-role connection that bypasses RLS.
- Verify with `src/lib/rls-validation.test.ts`: static assertions on migration text plus an opt-in live probe. The live probe requires `RLS_TEST_DATABASE_URL` to be a loopback disposable Postgres URL, runs in one transaction, and always rolls back. Never point it at production or a non-loopback host.

## Supabase Storage
- `src/lib/storage.ts` selects Supabase Storage when `SUPABASE_URL` (or `NEXT_PUBLIC_SUPABASE_URL`) and `SUPABASE_SERVICE_ROLE_KEY` are set; production requires them. Otherwise local filesystem under `STORAGE_DIR` (default `./storage`) in development only.
- Keys are normalized forward-slash relative paths under `users/<userId>/`. Always call `validateStorageKey()` before read/delete; reject absolute paths, backslashes, null bytes, `.`/`..` segments and empty keys.
- `deleteFile()` propagates Supabase and real filesystem errors (local `ENOENT` is tolerated). Never swallow a genuine deletion failure.
- Account deletion (`src/app/api/settings/account/route.ts`) fails closed: any candidate path that cannot be proven owned aborts the whole delete before any file or row is removed.

## Local tooling reality
Supabase CLI, `psql`, and pgTAP/`pg_prove` are **not installed** on this machine. Do not install packages or upgrade dependencies for schema work without an identified, justified gap. Use the existing Vitest static checks and opt-in loopback probes instead. No production database, migration, or infrastructure work is authorized.
