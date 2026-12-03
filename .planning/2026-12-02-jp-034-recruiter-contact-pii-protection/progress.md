# Progress Log

## Session: 2026-12-02

### Phase 1: Preparation (root-cause inspection / baseline)
**Status:** complete
**Started:** 2026-12-02
**Actions taken:**
- Verified git status: clean except untracked `.planning/`; HEAD `4e872cf` on `jp-025-027-cloud-worker-reliability` tracking origin; PR #3 open/mergeable.
- Inspected `company_contacts` in `0001_schema.sql`, `src/lib/schema.ts`, `src/lib/companies/contacts.ts`, both API routes, `src/lib/auth.ts` (`requireApiUser` throws AuthError 401), `src/lib/db.ts` (app connects as DATABASE_URL owner = postgres table owner, bypasses RLS), `0002_rls.sql`/`0005_rls_hardening.sql` (no company_contacts RLS), `rls-validation.test.ts`, `migration-readiness.ts/.test.ts`, `setup-supabase.js`, `e2e.yml`, `DB_BOOTSTRAP_READINESS.md`, `DATABASE_SCHEMA.md`.
**Files created/modified:** none (investigation only)

### Phase 2: Add forward-only migration 0007
**Status:** complete
**Actions taken:**
- Created `supabase/migrations/0007_company_contacts_rls.sql`: enables RLS on `public.company_contacts`, revokes all from `anon`/`authenticated`, no policies, no FORCE RLS, no PUBLIC grant, idempotent (`alter table if exists`).
**Files created/modified:** `supabase/migrations/0007_company_contacts_rls.sql` (new)

### Phase 3: Extend migration readiness
**Status:** complete
**Actions taken:**
- `src/lib/migration-readiness.ts`: added `CONTACTS_QUERIES` (`anon`, `authenticated`, `public.company_contacts`) + `DESCRIPTIONS`; added `0007` case to `queriesForMigration`.
- `src/lib/migration-readiness.test.ts`: added `0007` to MIGRATIONS; tests for missing `anon`/`authenticated`/`company_contacts` before 0007; test that missing `company_contacts` does NOT fail 0007 preflight and is never queried; all-present test; no fake objects; no secrets. Tests 25/25 pass.
- `scripts/setup-supabase.js`: added `0007_company_contacts_rls.sql` to MIGRATIONS array.
**Files created/modified:** `src/lib/migration-readiness.ts`, `src/lib/migration-readiness.test.ts`, `scripts/setup-supabase.js`

### Phase 4: Verify authenticated application access
**Status:** complete
**Actions taken:**
- Both routes keep `requireApiUser()`.
- Catch blocks in `contacts/route.ts` and `discover-contacts/route.ts` return `error.status` for `AuthError` (401) instead of blanket 400.
**Files created/modified:** `src/app/api/companies/[id]/contacts/route.ts`, `src/app/api/companies/[id]/discover-contacts/route.ts`

### Phase 5: Real PostgreSQL RLS and privilege tests
**Status:** complete
**Actions taken:**
- Extended `src/lib/rls-validation.test.ts`: added `TABLES_0005` (5 original tables); split static 0005 tests to use `TABLES_0005`; added static 0007/company_contacts tests (RLS enable, revoke, no policies, no FORCE, no grant); live probe applies 0007 after 0005; updated counts (12 denials/privileged, 6 default-deny). Tests 16/16 pass against fresh disposable PG `jobpilot_jp033a_fresh3` (PG 17.12).
- Before 0007: anon could read seeded contacts (meaningful baseline confirmed).
- After 0007: anon/authenticated denied SELECT/INSERT/UPDATE/DELETE; privileges revoked; RLS enabled.
- Defense in depth: re-grant SELECT inside rolled-back transaction, RLS still prevents access, rolled back.
- Trusted backend (postgres/service_role BYPASSRLS) still can SELECT/INSERT/UPDATE.
- All changes rolled back; nothing committed to disposable DB.
**Files created/modified:** `src/lib/rls-validation.test.ts`

### Phase 6: Update CI migration provisioning
**Status:** complete
**Actions taken:**
- `.github/workflows/e2e.yml`: applies `0007_company_contacts_rls.sql` after 0006; keeps Supabase-compatible fixtures, migration order, outbox + RLS assertions; no manual company_contacts DDL.
- `security-migrations.test.ts`: updated migration order test to expect 0001–0007.
**Files created/modified:** `.github/workflows/e2e.yml`, `src/lib/security-migrations.test.ts`

### Phase 7: Update documentation
**Status:** complete
**Actions taken:**
- `docs/DB_BOOTSTRAP_READINESS.md`: company_contacts RLS protection section added (shared data rationale, no user_id/auth.uid(), direct anon/authenticated denied, authenticated API path, trusted backend role = postgres owner bypasses RLS, how to run disposable PG RLS test); PostgreSQL verification section updated (migrations 0001→0007, 38 tables RLS, RLS suite 16/16).
- `DATABASE_SCHEMA.md`: company_contacts already listed as core table; no change needed (shared/no user_id rationale documented in DB_BOOTSTRAP_READINESS.md).
**Files created/modified:** `docs/DB_BOOTSTRAP_READINESS.md`

### Phase 8: Verification
**Status:** complete
**Actions taken:**
- `npm ci`: exit 0 (609 packages)
- `npm audit`: exit 0 (0 vulnerabilities)
- `npm run typecheck`: exit 0
- `npm run lint`: exit 0 (0 errors, 26 pre-existing warnings)
- `npm test`: 656 passed, 14 skipped (58 files, 2 skipped)
- `npm run test:e2e`: 30/30 passed
- `npm run build`: exit 0 (5 pre-existing warnings)
- RLS validation: 16/16 pass against fresh disposable PG
**Files created/modified:** none (verification only)

### Phase 9: Commit and push
**Status:** pending
**Actions taken:** none yet
**Files created/modified:** none yet

## Test Results

| Test | Input | Expected | Actual | Status |
|------|-------|----------|--------|--------|
| migration-readiness tests | missing/present prerequisites | 25 pass | 25 pass | PASS |
| RLS validation tests | fresh disposable PG, 0001-0007 | 16 pass | 16 pass | PASS |
| security-migrations tests | migration order 0001-0007 | pass | pass | PASS |
| Full unit suite | all tests | 656 pass | 656 pass | PASS |
| E2E suite | discovery→application | 30/30 pass | 30/30 pass | PASS |
| typecheck | tsc --noEmit | exit 0 | exit 0 | PASS |
| lint | eslint src | 0 errors | 0 errors / 26 warnings | PASS |
| build | next build | exit 0 | exit 0 | PASS |
| npm audit | vulnerability scan | 0 vulns | 0 vulns | PASS |

## Error Log

| Timestamp | Error | Attempt | Resolution |
|-----------|-------|---------|------------|
| 2026-12-02 | Static 0005 RLS tests checked company_contacts in 0005 file | 1 | Split static tests: 0005 checks TABLES_0005 (5 tables); added separate 0007/static company_contacts tests |
| 2026-12-02 | Static grant test matched "grant" in comment | 1 | Changed regex from `/\bgrant\b/i` to `/^\s*grant\b/im` |
| 2026-12-02 | Live probe hardcoded counts (10/5) for 5 tables | 1 | Updated to 12/12/6 for 6 tables including company_contacts |
| 2026-12-02 | security-migrations test expected migrations 0001-0006 | 1 | Updated to expect 0001-0007 |

## 5-Question Reboot Check

| Question | Answer |
|----------|--------|
| Where am I? | Phase 9 (commit and push) |
| Where am I going? | Commit JP-034, push to jp-025-027-cloud-worker-reliability, verify PR #3 cloud checks |
| What's the goal? | Protect shared recruiter contact data with RLS + revoke, preserving authenticated API access |
| What have I learned? | company_contacts RLS is in 0007 (not 0005); preflight must not require company_contacts before 0005; trusted backend role (postgres owner) bypasses RLS |
| What have I done? | All 9 phases complete except commit/push; all verification green |

---
*Update this file after completing a phase, running validation, or encountering an error.*