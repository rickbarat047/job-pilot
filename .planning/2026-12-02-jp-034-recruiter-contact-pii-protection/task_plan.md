# JP-034 — Recruiter Contact PII Protection

## Goal
Protect the shared `company_contacts` table against direct unauthorized database/PostgREST access while preserving legitimate authenticated JobPilot application functionality. Add migration 0007 (RLS + revoke all from anon/authenticated, no policies), extend migration readiness, fix API auth error handling, add RLS/privilege tests on a fresh disposable PostgreSQL, update CI migration provisioning and docs. Baseline commit `4e872cf` on branch `jp-025-027-cloud-worker-reliability`, PR #3.

## Constraints
- No production database access, secrets, Vercel env changes, production migrations, infra changes, real backup/restore, deployments/promotions, real job applications/recruiter emails.
- Do not weaken JP-031 TLS or JP-032 backup encryption.
- Do not modify unrelated features.
- Do not delete/overwrite `.planning/` or user-owned files.
- `company_contacts` is shared company-level data with NO `user_id` — do NOT add `auth.uid()` ownership policies.
- Do not push to `main`; no merge; no new PR. Push only to `jp-025-027-cloud-worker-reliability` to update PR #3.
- TDD: write failing tests first. Verify before claiming completion.

## Decisions
- Migration 0007: `alter table public.company_contacts enable row level security` + `revoke all on public.company_contacts from anon, authenticated`; no policies; no FORCE RLS; no PUBLIC grant; idempotent.
- Trusted backend DB role = postgres table owner (DATABASE_URL owner/superuser), bypasses RLS — retained, documented.
- API routes keep `requireApiUser()`; catch block returns `error.status` for AuthError (401) instead of blanket 400.
- Migration readiness 0007 preflight: `anon`, `authenticated`, `public.company_contacts` only (no Supabase Auth schema/auth.uid()).
- CI e2e.yml applies migration 0007 after 0006; keeps Supabase-compatible fixtures and outbox/RLS assertions.

## Phases
### Phase 1: Preparation (root-cause inspection / baseline)
**Status:** complete
- git status clean except untracked `.planning/`; HEAD `4e872cf` on `jp-025-027-cloud-worker-reliability` tracking origin; PR #3 open/mergeable (verified earlier).
- Inspected `company_contacts` in `0001_schema.sql`, `src/lib/schema.ts`, `contacts.ts`, both API routes, `auth.ts` (`requireApiUser` throws AuthError 401), `db.ts` (app connects as DATABASE_URL owner = postgres table owner, bypasses RLS), `0002_rls.sql`/`0005_rls_hardening.sql` (no company_contacts RLS), `rls-validation.test.ts`, `migration-readiness.ts/.test.ts`, `setup-supabase.js`, `e2e.yml`, `DB_BOOTSTRAP_READINESS.md`, `DATABASE_SCHEMA.md`.

### Phase 2: Add forward-only migration 0007
**Status:** complete
- Created `supabase/migrations/0007_company_contacts_rls.sql`: enable RLS, revoke all from anon/authenticated, no policies, no FORCE RLS, no PUBLIC grant, idempotent/repeat-safe.

### Phase 3: Extend migration readiness
**Status:** complete
- `src/lib/migration-readiness.ts`: added CONTACTS_QUERIES (`anon`, `authenticated`, `public.company_contacts`) + DESCRIPTIONS; added 0007 case to `queriesForMigration`.
- `src/lib/migration-readiness.test.ts`: added 0007 to MIGRATIONS; tests for missing anon/authenticated/company_contacts before 0007, test that missing company_contacts does NOT fail 0007, all-present test, no fake objects, no secrets. Tests 25/25 pass.
- `scripts/setup-supabase.js`: added `0007_company_contacts_rls.sql` to MIGRATIONS array.

### Phase 4: Verify authenticated application access
**Status:** complete
- Both routes keep `requireApiUser()`.
- Catch blocks in `contacts/route.ts` and `discover-contacts/route.ts` return `error.status` for `AuthError` (401) instead of blanket 400.

### Phase 5: Real PostgreSQL RLS and privilege tests
**Status:** complete
- Extended `src/lib/rls-validation.test.ts`: added `TABLES_0005` (5 original tables), split static 0005 tests to use `TABLES_0005`; added static 0007/company_contacts tests (RLS enable, revoke, no policies, no FORCE, no grant); live probe applies 0007 after 0005; updated counts (12 denials/privileged, 6 default-deny). Tests 16/16 pass against fresh disposable PG `jobpilot_jp033a_fresh3` (PG 17.12).
- Before 0007: anon could read seeded contacts (meaningful baseline confirmed).
- After 0007: anon/authenticated denied SELECT/INSERT/UPDATE/DELETE; privileges revoked; RLS enabled.
- Defense in depth: re-grant SELECT inside rolled-back transaction, RLS still prevents access, rolled back.
- Trusted backend (postgres/service_role BYPASSRLS) still can SELECT/INSERT/UPDATE.
- All changes rolled back; nothing committed to disposable DB.

### Phase 6: Update CI migration provisioning
**Status:** complete
- `.github/workflows/e2e.yml`: applies `0007_company_contacts_rls.sql` after 0006; keeps Supabase-compatible fixtures, migration order, outbox + RLS assertions; no manual company_contacts DDL.
- `security-migrations.test.ts`: updated migration order test to expect 0001–0007.

### Phase 7: Update documentation
**Status:** complete
- `docs/DB_BOOTSTRAP_READINESS.md`: company_contacts RLS protection section added (shared data rationale, no user_id/auth.uid(), direct anon/authenticated denied, authenticated API path, trusted backend role = postgres owner bypasses RLS, how to run disposable PG RLS test); PostgreSQL verification section updated (migrations 0001→0007, 38 tables RLS, RLS suite 16/16).
- `DATABASE_SCHEMA.md`: company_contacts already listed as core table; no user_id — shared data noted in DB_BOOTSTRAP_READINESS.md.

### Phase 8: Verification
**Status:** complete
- `npm ci`: exit 0 (609 packages)
- `npm audit`: exit 0 (0 vulnerabilities)
- `npm run typecheck`: exit 0
- `npm run lint`: exit 0 (0 errors, 26 pre-existing warnings)
- `npm test`: 656 passed, 14 skipped (58 files, 2 skipped)
- `npm run test:e2e`: 30/30 passed
- `npm run build`: exit 0 (5 pre-existing warnings)
- RLS validation: 16/16 pass against fresh disposable PG

### Phase 9: Commit and push
**Status:** pending
- Commit `JP-034: protect shared recruiter contact data`; push to `jp-025-027-cloud-worker-reliability` only; update PR #3; no main push/merge/new PR.

## Next Step
Commit `JP-034: protect shared recruiter contact data`, push to `jp-025-027-cloud-worker-reliability`, verify remote SHA and PR #3 cloud checks.
