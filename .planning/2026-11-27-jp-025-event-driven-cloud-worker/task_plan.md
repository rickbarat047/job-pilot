# Task Plan — JP-025 Event-Driven Cloud Worker

## Goal
Convert browser automation to an event-driven GitHub Actions cloud worker with no personal PC, no paid infrastructure, no Vercel deploy, and no push to main. Queue remains authoritative; dispatch on browser-apply insert; worker drains queue and exits on idle/max runtime.

## Constraints
- Baseline aac6288. No push, deploy, production DB/env changes, real applications, or emails.
- No paid hosting/provider, no local Windows worker in production, no Docker Desktop requirement.
- TDD, no weakened auth/approval/RLS, never print secrets, mock GitHub API in tests.
- Final: code + local verification only; await operator approval before commit/push/deploy.

## Decisions
- Server-only dispatch via GitHub REST workflow_dispatch; token `GITHUB_WORKER_DISPATCH_TOKEN` server-only; ref `main`; no PII in inputs.
- No heartbeat gate for queueing; queued until claimed.
- ONE_SHOT runner drains queue sequentially with idle timeout and max runtime; truthful results and offline heartbeat on normal end.
- Health/UI distinguishes configured/idle/running/processing/dispatch failure/stale.

### Phase 1: Audit current implementation
**Status:** complete
Inspect workflows, worker scripts, automation/task/result/submit routes, health, UI components/tests, git state; document queue lifecycle and permanent-worker assumptions.

### Phase 2: Server-only GitHub dispatch module
**Status:** complete
Implement `src/lib/cloud-worker-dispatch.ts` with bounded timeout, safe retries, missing config validation, no secret/PII exposure, allowlisted repo/workflow/ref; TDD with mocked GitHub API.

### Phase 3: Queue-first application flow
**Status:** complete
Remove heartbeat gate in submit route and automation path; dispatch only on browser-apply insert; preserve queued state on dispatch failure; add tests.

### Phase 4: Queue-draining worker
**Status:** complete
Extend browser worker to drain tasks sequentially, idle shutdown 30–45s, max runtime, graceful offline heartbeat; preserve atomic claim and idempotent results; tests.

### Phase 5: Workflow update
**Status:** complete
Update browser-worker.yml: workflow_dispatch primary, scheduled fallback, manual diagnostics, npm ci/lockfile Playwright, bounded execution, safe concurrency, minimal permissions.

### Phase 6: Health and UI semantics
**Status:** complete
Update health endpoint and Settings → Browser Automation Worker to distinguish cloud states without degrading app for idle dispatch-configured worker; keep heartbeat diagnostics visible.

### Phase 7: Tests and verification
**Status:** complete
Add dispatch/queue/drain/health tests with mocked GitHub API; run npm ci, audit, typecheck, lint, test, test:e2e, build.

### Phase 8: Documentation and delivery
**Status:** complete
Update README and worker docs with cloud architecture, local dev only Windows worker, env var/token permissions without values; final evidence report; no push/deploy.

## Next Step
Audit actual code and git state; record findings before changing code.
## Final evidence

All 8 phases complete. Dispatch 22/22; queue-flow targeted 66/66; drain 50/50; full verification: npm ci 0, audit 0, typecheck 0, lint 0 errors/26 warnings, npm test 47 files 436 passed/8 skipped, test:e2e 30/30, build 0. No push/deploy/production access.
