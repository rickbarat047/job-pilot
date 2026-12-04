# JP-019 — Production Security Closeout and Migration Readiness

## Goal
Close the remaining JP-018 security gaps with evidence: header-only worker auth, real DOCX OOXML validation, disposable validation of RLS migration 0005 plus an operator runbook, complete account-data cleanup, dependency audit, and full verification. Never touch production data/secrets/deployments; do not claim production readiness from CI alone.

## Constraints
- Baseline b5bc03c (JP-018). Inspect actual code/commits; do not trust prior report blindly.
- No production DB, secrets, migrations, deployments, real applications, emails or employer sites.
- Disposable local Postgres only; TDD failing test before each fix; no weakened auth/approval.
- Never print secrets; no `npm audit fix --force`; no unnecessary major upgrades.
- Standing user preference: commit/push after successful task (judgment on sensitive ops).

## Phases

### Phase 1: Inspect baseline and confirm concrete gaps
**Status:** complete
- Read recent commits, recovery docs, worker auth endpoints/clients, upload-validation.ts, 0005 migration, account cleanup, dependency audit output.

### Phase 2: Header-only worker authentication
**Status:** complete
- Remove JSON-body `token` acceptance from every worker endpoint; require header/Bearer; update clients; add rejection tests and log-redaction checks.

### Phase 3: DOCX OOXML validation
**Status:** complete
- Validate required OOXML entries, entry count/size/ratio limits, path traversal safety; keep 10MB limit; malformed/truncated/malicious-archive tests; no orphaned files.

### Phase 4: RLS 0005 validation and operator runbook
**Status:** complete
- Disposable Postgres with anon/authenticated/service roles; prove anon/auth denied and server ops work; integrate into DB/E2E validation; write runbook with preflight, backup evidence, exact steps, post-checks, rollback, failure recovery.

### Phase 5: Account-data cleanup and dependency audit
**Status:** complete
- Enumerate all user-owned files; safe cleanup without cross-user deletion; partial-failure tests; retention documentation. Fresh `npm audit`, minimal justified updates, no force.

### Phase 6: Full verification, docs, delivery
**Status:** complete
- Run npm ci, typecheck, lint, test, test:e2e, build; update OPENCODE_PROJECT_RECOVERY.md; final evidence-based report; commit/push.

## Next Step
Inspect the baseline code and commit history, then write the first failing security test for header-only worker auth.

## Final evidence (2026-11-26)

- Header-only worker auth: verifyWorkerToken header/Bearer only; all worker routes and browser-worker claim/result bodies header-only; worker-auth tests 11/11 green.
- DOCX OOXML validation: docx-zip.ts structural validation + upload-validation tests 35/35 green; 10MB cap preserved.
- RLS 0005: docs/RLS_0005_OPERATOR_RUNBOOK.md + src/lib/rls-validation.test.ts + disposable step in e2e workflow; 12/12 on disposable PG, skips without RLS_TEST_DATABASE_URL.
- Account cleanup + dependency audit: full user-owned file cleanup, 8/8 security tests, npm audit 0 vulnerabilities (playwright 1.65.1, eslint-config-next/minimatch fixed).
- Full verification: npm ci exit 0 (0 vulns), typecheck 0, lint 0 errors/26 warnings, npm test 39 files 274 passed/8 skipped, npm run test:e2e 30/30 after installing Playwright 1.65.1 browsers, build 0.
- No production DB/data/secrets/migrations/deployments; no real applications or emails. Operator must apply RLS 0005 only after approved backup evidence.