# Task Plan — JP-016 Discovery to Application E2E

## Goal
Exercise the real JobPilot workflow from discovery through a **REAL Playwright browser
submission** against a local fake employer, using an isolated disposable PostgreSQL
database, deterministic fixture jobs, and stubs only at the AI/source boundaries. No
production data, credentials, employer sites, AI keys, email services, or live
submissions may be used. Evidence must distinguish a genuine browser submission from a
mocked worker result.

## Next Step
Update `OPENCODE_PROJECT_RECOVERY.md` with the verified 27/27 E2E evidence, re-run the
full verification suite on the final tree, and deliver the final report. No commit/push
without explicit user approval.

## Current Phase
Phase 6 — Delivery

## Phases

### Phase 1: Audit existing implementation
**Status:** complete
- Audited discovery API/adapters, jobs API, tailor/approve/submit routes, worker claim
  and result endpoints, state machine, AI provider and test infrastructure.
- Identified seams and defects: fixture source needed, assumed-success fallback,
  non-idempotent worker result, 12h worker online window.

### Phase 2: Isolated E2E environment
**Status:** complete
- Portable PostgreSQL 17.12 disposable cluster (127.0.0.1:55432, DB `jobpilot_e2e`)
  with migrations 0001 + 0003.
- Playwright 1.49 + manually installed headless shell; local stub server (AI + fake
  employer); env-gated fixture source adapter; `npm run test:e2e`.

### Phase 3: Complete workflow stages A–F
**Status:** complete
- A: discovery with normalization/duplicates/source errors/matches — 3 fixture jobs
  discovered and matched via real `/api/discovery/run`.
- B: jobs API and persisted match scores — jobs visible to the test user.
- C: tailoring/documents/Draft Ready — real AI stub used (`provider === "ai"`),
  documents generated, application in Draft Ready.
- D: approval transitions — approve 200; submit before approve rejected (400).
- E: worker online/claim/REAL Playwright submission — real `browser-worker.mjs`
  ONE_SHOT=1 claimed the task, submitted the local fake employer form, reported an
  explicit confirmation and exited 0.
- F: result endpoint — application moved to Applied only after verified browser
  success; events, task status and DB state agree.

### Phase 4: Failure scenarios and reliability fixes
**Status:** complete
- Verified claim without worker token → 401; unapproved submit → 400.
- Verified duplicate worker result accepted with an extra event (known non-idempotent
  `recordWorkerResult()` defect; documented, not hidden).
- Verified AI stub failure → deterministic fallback still returns 200 for a fresh job.
- No auth, approval, or rate-limit weakening was introduced.

### Phase 5: CI coverage and full verification
**Status:** complete
- Added `npm run test:e2e` and `.github/workflows/e2e.yml` with a disposable postgres:17
  service, migrations, Playwright install, and the E2E harness.
- Verified locally: `npm test` 26 files / 172 passed / 3 skipped; typecheck PASS;
  lint 0 errors / 26 pre-existing warnings; build exit 0; `node scripts/e2e/run.mjs`
  27/27 checks passed.
- Documented in `docs/E2E_DISCOVERY_TO_APPLICATION.md`.

### Phase 6: Delivery
**Status:** in_progress
- Update `OPENCODE_PROJECT_RECOVERY.md` with verified evidence and known defects.
- Deliver the final report (architecture, files, real vs simulated, evidence, blockers).
- Ask the user before any commit/push/deploy.

## Constraints
- No production DB credentials, user accounts, employer sites, AI keys, email services,
  or live submissions.
- No weakening auth/authz/rate limits/approval; workflow transitions through real APIs.
- Keep the existing unit suite intact; do not hide warnings or weaken assertions.
- Never print secrets; no commit/push/deploy without explicit approval.

## Errors Encountered
| Error | Attempt | Resolution |
|-------|---------|------------|
| Playwright headless-shell install hung after download | 3 | Manually downloaded and extracted build 1148 zip |
| Postgres down after restart | 1 | Restarted disposable cluster with pg_ctl |
| AI stub path mismatch | 1 | Accept `/v1/chat/completions` |
| E2E fallback reused already-tailored job | 1 | Added third fixture job |
| `next start` forced production rate-limit fail-closed | 1 | Use `next dev` with NODE_ENV=development |
