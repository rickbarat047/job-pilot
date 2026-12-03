# JP-033A — Fix Fresh Supabase Bootstrap Preflight

## Goal
Correct the migration-readiness preflight so a fresh database can bootstrap: `public.company_reviews` is created by migration 0005, so it must not be a prerequisite of 0005. Run the actual setup flow on disposable PostgreSQL with local-only Supabase compatibility fixtures, verify migrations 0001–0006 in order, RLS, and the worker outbox, then commit and push only to `jp-025-027-cloud-worker-reliability` and report PR #3 cloud checks.

## Constraints
- Baseline: branch `jp-025-027-cloud-worker-reliability`, commit `808af0ab15fc8ff47e8608b11c2efbd3167858e2`, PR #3.
- No production DB connections, secrets, Vercel env changes, real migrations, deployments or promotions.
- No push to main, no merge, no new PR, no history rewrite, no deleting user files or `.planning/`.
- Preserve JP-031 strict TLS, JP-032 pinned age checksum/encrypted-only backup, RLS/revokes, Supabase auth preflight, worker outbox checks.
- TDD: write failing tests before code; never print secrets or full connection strings.
- Commit and push only to the feature branch after verification.

## Decisions
- `HARDENING_QUERIES` checks only prerequisites that must exist BEFORE 0005: `anon`, `authenticated`, `public.users`, `public.companies`, `public.company_career_pages`, `public.worker_status`, `public.app_meta`.
- `public.company_reviews` is owned by 0005 (`CREATE TABLE IF NOT EXISTS`); preflight must not require it.
- Fresh migration verification uses local-only roles `anon`/`authenticated`, `auth` schema and `auth.uid()` stub, created by the disposable harness, never by setup-supabase.js.
- Preflight stays read-only and fail-closed on genuinely missing prerequisites.

## Phases

### Phase 1: Inspect current readiness implementation and reproduce issue
**Status:** in_progress

- Read `src/lib/migration-readiness.ts`, its test, `scripts/setup-supabase.js`, `0001_schema.sql`, `0005_rls_hardening.sql`, `docs/DB_BOOTSTRAP_READINESS.md`.
- Confirm `company_reviews` is incorrectly required before 0005.

### Phase 2: Correct 0005 prerequisite list and tests
**Status:** pending

- Remove `company_reviews` from `HARDENING_QUERIES`; keep all other checks.
- Update tests: missing companies/users/career_pages/worker_status/app_meta fail; missing company_reviews does NOT fail 0005 preflight; read-only; no fake objects.
- Add migration-ordering test with local fixtures proving 0005 creates `company_reviews`.

### Phase 3: Verify actual setup-supabase flow on disposable PG
**Status:** pending

- Run `scripts/setup-supabase.js` against fresh disposable PG with local-only compatibility fixtures and no manual `company_reviews`.
- Confirm migrations 0001–0006 succeed and preflight runs before dependent migrations.

### Phase 4: Documentation, full verification, commit and push
**Status:** pending

- Update `docs/DB_BOOTSTRAP_READINESS.md` to remove contradictory prerequisite statement.
- Run migration-readiness, fresh PG integration, RLS validation, full unit tests, E2E, typecheck, lint, build.
- Commit `JP-033A: fix fresh database bootstrap preflight`, push to feature branch, verify PR #3 cloud checks.

## Next Step
Inspect the readiness files and write the first failing test for the corrected 0005 prerequisite list, then implement the fix.

## Errors Encountered
| Error | Attempt | Resolution |
|-------|---------|------------|
| — | — | None yet |
