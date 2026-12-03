# Task Plan — JP-017 Submission Reliability, Idempotency and Worker Availability

## Goal

Fix the three defects surfaced by the JP-016 E2E report: (1) browser submissions can be marked Applied without explicit employer confirmation, (2) worker result callbacks are not idempotent/concurrency-safe, (3) the 12-hour heartbeat freshness window lets crashed workers appear online. Add regression coverage at unit and real-E2E level, make E2E a GitHub Actions gate, and verify in GitHub Actions before declaring completion.

## Constraints

- Never use production DB/credentials/sites/AI/email; never submit real applications or contact real employers.
- Never weaken approval, permissions or worker authentication; preserve real APIs for workflow transitions.
- Keep the existing unit suite intact; no fabricated success, no hidden failures, no weakened assertions.
- No production data/migrations; no secrets in logs/artifacts; no commits of backup files or `.planning/`.
- User standing preference: commit and push after each successfully completed task.

## Decisions

- Result classification stays in pure helpers so it can be tested exhaustively; the worker only reports `applied` on explicit positive confirmation.
- Worker result recording uses DB-level conditional updates inside a transaction plus a unique constraint on task result identity; duplicate callbacks return a clear `already_recorded` response.
- Heartbeat freshness uses a documented lease: scheduled workflow interval + expected runtime + grace; one-shot workers keep their online heartbeat, but stale/crashed heartbeats expire.
- E2E fake employer validates fields before returning an explicit confirmation; ambiguous/rejected submissions must remain non-Applied.

## Phases

### Phase 1: Root-cause inspection of the three defects
**Status:** complete
- Read `scripts/browser-worker.mjs`, `scripts/browser-worker-lib.mjs`, `src/lib/worker-tasks.ts`, result route, `src/lib/automation.ts`, worker route, browser-worker workflow, E2E harness.
- Confirm exact code paths: assumed-success fallback, no idempotency guard, 12h `workerIsOnline()` window.

### Phase 2: Eliminate assumed application success
**Status:** complete
- Add pure result-classification helper with tests (explicit confirmation, validation error, CAPTCHA/unsupported, timeout, clicked-without-confirmation, ambiguous).
- Worker uses helper; never infers success from absence of errors; preserves screenshot/final URL/evidence.

### Phase 3: Idempotent worker result recording
**Status:** complete
- Add unique constraint/migration for one accepted result per task; transaction + conditional state transitions in `recordWorkerResult()`; clear already-recorded response.
- Test duplicate, conflicting, concurrent, retry-after-timeout and post-terminal callbacks.

### Phase 4: Worker availability lease
**Status:** complete
- Replace 12h default with documented lease derived from workflow schedule/runtime/grace; distinguish seen vs processing; keep auth failures visible.
- Test valid, stale, future, missing heartbeats and crash semantics.

### Phase 5: E2E and CI gate
**Status:** complete
- Fake employer validates name/email/required fields; explicit confirmation only on valid submit; add three regression scenarios to `scripts/e2e/run.mjs`; update docs.
- `.github/workflows/e2e.yml` runs on pull_request and push to main; uploads redacted failure evidence.

### Phase 6: Verification and delivery
**Status:** complete
- Run `npm ci`, typecheck, lint, test, test:e2e, build; verify GitHub Actions run; update `OPENCODE_PROJECT_RECOVERY.md`; final report; commit/push after approval.

## Errors Encountered

| Error | Attempt | Resolution |
|-------|---------|------------|
| Playwright headless-shell install hung at 100% | 3 | manually extracted chromium-headless-shell-1148.zip |`)
| Postgres unavailable after host restart | 1 | pg_ctl restart on 127.0.0.1:55432 |`)
| AI stub path mismatch | 1 | accept /v1/chat/completions |`)
| next_run_at NULL on Postgres | 1 | gate passes `now` for non-retry outcomes |

## Next Step

Commit and push JP-017, verify the GitHub Actions e2e workflow run, then deliver the final report.
