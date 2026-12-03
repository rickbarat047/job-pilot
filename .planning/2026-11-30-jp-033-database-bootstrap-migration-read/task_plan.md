# JP-033 — Database Bootstrap and Migration Readiness

## Goal
Close the JP-030 schema drift and migration setup gaps: SQLite app_meta parity, a self-contained company_reviews migration, no hidden E2E schema fixtures, fail-closed Supabase prerequisite preflight in setup-supabase.js, testable readiness checks, fresh SQLite/PG migration verification, documentation, and full verification. Work on branch `jp-025-027-cloud-worker-reliability` against PR #3; never touch production.

## Constraints
- Baseline commit `354db93079b78d6dccf60db0169e588917f898c2`; branch `jp-025-027-cloud-worker-reliability`; PR #3.
- No production DB/secrets/credential reads/migrations, Vercel env/infra changes, real job applications, deploys/promotions, history rewrites, merges, pushes to main, or new PR.
- Do not delete/overwrite `.planning/` or user-owned files.
- TDD first; no weakened auth/RLS/JP-031 TLS; never print secrets/connection URLs.
- Disposable SQLite/PG only; commit and push to the existing feature branch after verification.

## Decisions
- Add app_meta to SQLite SCHEMA_SQL to match PG.
- Put `CREATE TABLE IF NOT EXISTS public.company_reviews` into 0005 before RLS/revokes, matching SQLite shape exactly; keep default-deny RLS.
- Remove manual company_reviews DDL from E2E workflow; keep migrations 0001–0006 and local-only Supabase compatibility fixtures.
- Refactor setup-supabase.js preflight into testable helpers; fail closed on missing anon/authenticated/auth schema/auth.uid(); never auto-create fake production auth objects.

## Phases

### Phase 1: Baseline and drift inventory
**Status:** complete
- Verified branch/HEAD/clean tree; inspect schema.ts, 0001, 0005, 0006, E2E workflow, setup-supabase.js.

### Phase 2: SQLite app_meta parity
**Status:** complete
- Add app_meta to SCHEMA_SQL; test fresh in-memory SQLite bootstrap and CRUD.

### Phase 3: company_reviews self-contained migration and E2E fixture removal
**Status:** complete
- Add IF NOT EXISTS table to 0005 before RLS/revokes; delete redundant DDL from e2e.yml; verify repeatability.

### Phase 4: setup-supabase.js readiness preflight
**Status:** complete
- Testable preflight helpers; role/auth/relation checks; sanitized errors; no fake roles/functions; TLS preserved.

### Phase 5: Fresh SQLite and PG migration verification
**Status:** complete
- Fresh SQLite app_meta + cron/bootstrap; fresh disposable PG with CI-only compatibility fixtures, migrations 0001–0006, RLS/outbox assertions, idempotency.

### Phase 6: Verification, documentation, commit/push
**Status:** complete
- npm ci/audit/typecheck/lint/tests/E2E/build; update docs and recovery; commit `JP-033: fix database bootstrap and migration readiness`; push feature branch; verify PR #3 cloud checks.

## Next Step
Inspect the affected files in parallel via disjoint subagents, then write the first failing SQLite app_meta test and implement fixes.

## Errors Encountered
| Error | Attempt | Resolution |
|-------|---------|------------|
| — | — | None yet |
