# JP-035 — Worker and API Security Hardening

## Goal
Fix remaining worker/API security and reliability findings from JP-030:
1. Harden cron authentication (headers only, timing-safe compare, no query-param secret)
2. Harden worker document path containment (provider-independent validation)
3. Fix execution-report affected-row count (use affectedRows helper)
4. Fix Docker worker packaging (consistent runtime, no broken imports)
5. Redact raw worker errors (no secrets/PII in logs)
6. Review legacy recordWorkerResult() reachability
7. Update documentation
8. Full verification
9. Commit and push to jp-025-027-cloud-worker-reliability (update PR #3)

## Baseline
Commit `e4da965cc42ff06d76ec8237b0b9ab073ed1d96f` on branch `jp-025-027-cloud-worker-reliability`, PR #3.

## Constraints
- No production database access, secrets, Vercel env changes, production migrations, infra changes, real backup/restore, deployments/promotions, real job applications/recruiter emails.
- Do not weaken JP-031 TLS, JP-032 backup encryption, JP-034 recruiter-contact RLS.
- Do not delete/overwrite `.planning/` or user-owned files.
- Do not push to `main`, do not merge PR #3, do not create a new PR.
- TDD: write failing tests first. Verify before claiming completion.

## Decisions
- Cron: headers only (`x-cron-secret` or `Authorization: Bearer`), `crypto.timingSafeEqual`, ignore `?secret=`, missing `CRON_SECRET` → 503 in production.
- Document path: provider-independent validation before read; reject absolute paths, `..`, backslashes, empty/malformed keys; generic 4xx; never expose paths/errors in responses.
- Execution report: use `affectedRows()` helper; `Number(result ?? 0)` → NaN → null.
- Docker: `browser-worker.mjs` imports `../src/lib/worker-execution.ts` (a `.ts` file) which Node can't run directly; remove unused one-shot worker from the container image (CMD is `persistent-worker.mjs`), or transpile. Keep image running as non-root user, no `.env`, no secrets in image layer.
- Logging: structured sanitized error categories, never emit raw exception objects or unfiltered `error.message`, never log credential-bearing URLs/headers.
- Legacy `recordWorkerResult()` in `worker-tasks.ts`: research reachability first; document if unreachable; remove only if no compatibility risk.
- Tests: cron auth (9 tests), document path containment (10 tests), execution-report (5 tests), worker logging (PII redaction tests).

## Phases
### Phase 1: Preparation (root-cause inspection)
**Status:** complete
- git status clean except untracked `.planning/`; HEAD `e4da965` on `jp-025-027-cloud-worker-reliability` tracking origin; PR #3 open/mergeable (verified).
- Inspected `src/app/api/cron/tick/route.ts` (query-param secret, `!==` compare, Bearer support), `src/app/api/automation/worker/documents/[id]/route.ts` (`readFile(doc.path)` without provider-independent validation), `src/lib/storage.ts` (`readFile` uses `absoluteStoragePath` for local but Supabase treats path as object key without validation), `src/app/api/automation/worker/execution/route.ts` (`Number(result ?? 0)` → NaN), `src/lib/db.ts` (`affectedRows` helper exists at line 360), `src/lib/worker-execution.ts`, `scripts/browser-worker.mjs` (imports `../src/lib/worker-execution.ts` — a `.ts` file Node can't run), `scripts/persistent-worker.mjs`, `scripts/browser-worker-lib.mjs`, `Dockerfile.browser-worker` (CMD is `persistent-worker.mjs`, copies browser-worker.mjs but not worker-execution.ts), `src/lib/worker-tasks.ts` (legacy `recordWorkerResult` at line 163), `src/lib/worker-result.ts` (active idempotent result-recording), `package.json`, `docs/CLOUD_WORKER.md`, `docs/WORKER_DEPLOYMENT.md`, `worker/README.md`.

### Phase 2: Harden cron authentication
**Status:** pending
- Write failing tests first: valid `x-cron-secret`, valid Bearer, missing header, invalid secret, `?secret=` cannot authenticate, valid query secret without header fails, production missing `CRON_SECRET` → 503, unequal-length tokens fail safely, no secret in responses/logs.
- Implement: headers-only auth, `crypto.timingSafeEqual` with unequal-length safe handling, ignore URL query params, preserve Bearer + `x-cron-secret`, missing `CRON_SECRET` → 503 in production.

### Phase 3: Harden worker document path containment
**Status:** pending
- Write failing tests: valid PDF, valid DOCX, `../` traversal, absolute path, Windows drive-style, backslash traversal, empty/malformed key, Supabase rejects same unsafe keys, valid files readable, invalid paths never call storage read.
- Implement: provider-independent validation in `src/lib/storage.ts` `readFile` (and/or route layer), apply to both local and Supabase, generic 4xx, never expose paths/errors.

### Phase 4: Fix execution-report affected-row count
**Status:** pending
- Write failing tests: PostgreSQL `rowCount: 1`, SQLite `changes: 1`, zero affected rows, missing result, invalid shape, execution report without workflow run ID returns `updated: 0`.
- Implement: use `affectedRows()` helper in `execution/route.ts`.

### Phase 5: Fix Docker worker packaging
**Status:** pending
- Determine supported entrypoints and their imports; `browser-worker.mjs` imports `../src/lib/worker-execution.ts` (`.ts`) which Node can't run directly.
- Fix `Dockerfile.browser-worker`: remove unused `browser-worker.mjs` from image (CMD is `persistent-worker.mjs`), or transpile `worker-execution.ts`.
- No `.env`, no secrets in image, non-root user, SIGTERM preserved, Playwright/Chromium compatible.

### Phase 6: Redact raw worker errors
**Status:** pending
- Review all logging paths in `scripts/browser-worker.mjs`: resume-document download failure (line 826), fatal startup/runtime (line 927), heartbeat/claim/result failures (lines 190, 215, 337, 358, 394).
- Implement structured sanitized error categories, never emit raw exception objects, never log credential-bearing URLs/headers.
- Add regression tests injecting errors with worker token, candidate email/name, local file path, Supabase path, sensitive URL query values.

### Phase 7: Review legacy `recordWorkerResult()` reachability
**Status:** pending
- Complete repository reference search for `recordWorkerResult` from `src/lib/worker-tasks.ts`.
- Document evidence if unreachable; remove only if no compatibility risk.
- Add/update tests for active idempotent path in `src/lib/worker-result.ts`.

### Phase 8: Update documentation
**Status:** pending
- `docs/CLOUD_WORKER.md`, `docs/WORKER_DEPLOYMENT.md`, `worker/README.md`: header-only cron auth, document path validation, execution-report semantics, supported Docker entrypoint, safe logging expectations.

### Phase 9: Verification
**Status:** pending
- `npm ci`, `npm audit`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e`, `npm run build`.
- Report exact counts/skips/failures.

### Phase 10: Commit and push
**Status:** pending
- Commit `JP-035: harden worker and API security`; push to `jp-025-027-cloud-worker-reliability` only; update PR #3; no main push/merge/new PR.

## Next Step
Write failing tests for cron authentication (Phase 2 RED).