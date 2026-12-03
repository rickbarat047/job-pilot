# Task Plan — JP-026 Cloud Worker Reliability Hardening

## Goal
Resolve the JP-025 independent-review blocking issues with a cloud-only, DB-backed, durable GitHub Actions browser-worker architecture. No paid infrastructure and no production access, deploy, push, commit or migration. Preserve all JP-025 uncommitted work; never commit `backups/`.

## Constraints
- Baseline: JP-025 uncommitted tree (`aac6288` + JP-025 modifications/untracked).
- Cloud-only: Next.js/Vercel + Supabase Postgres + GitHub-hosted runners. No Windows PC, Task Scheduler, local process, Docker Desktop, WSL, Render/Fly/Railway/paid VPS.
- No production DB/data/secrets/migrations/deploy/push/commit; no real applications or emails.
- Keep approvals, autonomy, permissions, demo-mode, atomic claim and idempotent result protections.
- TDD where practical; never weaken auth/RLS/health/lease semantics; never print secrets.
- Leave all changes uncommitted and unpushed for operator review.

## Decisions
- DB-backed dispatch outbox is authoritative; GitHub dispatch is a side effect, not proof of completion.
- `concurrency.queue: max` in the workflow with a bounded cap; DB recovery is still required.
- Awaited bounded dispatch inside the request, recording outcome; no fire-and-forget.
- Unified worker state model consumed by health, worker API and Settings UI.
- `GITHUB_API_URL` override only in non-production and loopback-only.
- Minimal DB-compatible additions shared between PostgreSQL migration and SQLite schema/bootstrap.

## Phases

### Phase 1: Inspect baseline and JP-025 review evidence
**Status:** complete
- Inspect working tree, JP-025 diff/untracked files, `docs/CLOUD_WORKER.md`, review report, DB abstractions, migrations and SQLite schema.
- Record exact current queue lifecycle and permanent-worker assumptions.

### Phase 2: GitHub concurrency queue
**Status:** complete
- Update `.github/workflows/browser-worker.yml` to `concurrency: group: browser-worker, cancel-in-progress: false, queue: max` with bounded cap.
- Keep workflow_dispatch primary, scheduled fallback, contents: read, no self-hosted runner.

### Phase 3: Durable dispatch outbox
**Status:** complete
- Add DB-backed outbox records for browser-apply tasks: pending/leased/accepted/failed, attempts, next retry, last attempt, sanitized error, timestamps, unique task relation.
- Atomic task+outbox insertion; no PII/documents/payloads in outbox.
- Atomic claim/coalescing, bounded batch, bounded timeouts/retries, lease expiry, conservative ambiguous outcomes.

### Phase 4: Serverless-durable dispatch
**Status:** complete
- Remove fire-and-forget dispatch; await bounded dispatch within request handling and persist result.
- Preserve queued task and recovery on dispatch failure; keep valid submissions working while idle.

### Phase 5: Queue-aware recovery
**Status:** complete
- Extend `src/app/api/cron/tick/route.ts` and scheduled fallback to detect queued-without-dispatch, expired leases, retry failures, stale queued tasks, claimed-never-completed and ended workflow runs.
- Safe concurrency; never delete queued on dispatch failure or reset possibly-processing tasks.

### Phase 6: Unified worker health/UI state
**Status:** complete
- Implement `not_configured`, `idle`, `dispatching`, `dispatched`, `running`, `processing`, `dispatch_failed`, `execution_failed`, `stale` across health route, worker route, helpers and Settings UI.
- Expose last dispatch/execution, oldest queued age and consecutive failures; never hide failures.

### Phase 7: Secure GITHUB_API_URL
**Status:** complete
- Production: fixed official URL only; ignore/reject override.
- Non-production: loopback-only validated protocol/hostname, reject userinfo/arbitrary domains/unsafe protocols; add all specified negative tests.

### Phase 8: Workflow execution tracking
**Status:** complete
- Record run/execution id, start/completion, status, tasks processed/succeeded/failed and sanitized failure.
- Use GitHub workflow metadata safely; no false processing on setup failure; no extra permissions unless justified.

### Phase 9: Reliability and DB compatibility tests
**Status:** complete
- Add the 20 required scenarios with mocked GitHub API and no real dispatch/applications.
- Validate migrations + SQLite schema/bootstrap, indexes/unique constraints, cleanup/retention on disposable Postgres and SQLite.

### Phase 10: Full verification and delivery
**Status:** complete
- Run `npm ci`, `npm audit`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e`, `npm run build`; inspect exit codes and investigate failures.
- Final report with independent-review readiness decision, risks and required env vars. No commit, push or deploy.

## Next Step
Fill `findings.md` and `progress.md`, re-attest this plan, then begin Phase 1 inspection before any code changes.

## Final Next Step

None. All phases complete and locally verified. Await explicit operator approval before any commit, push, deploy, production migration 0006, or Vercel environment configuration.

## Final evidence

- Architecture: DB-backed dispatch outbox is authoritative; GitHub Actions dispatch is durable/awaited; queue-aware recovery via cron tick; unified 9-state worker model; loopback-only non-prod GITHUB_API_URL override; workflow concurrency group browser-worker with cancel-in-progress:false and queue:max (100 pending).
- Files: NEW `src/lib/worker-dispatch-outbox.ts`, `src/lib/worker-state.ts`, `src/lib/worker-execution.ts`, execution API route, migration 0006; modified dispatch module/tests, submit route, automation.ts, cron tick, health route/tests, worker route, Settings UI, browser-worker scripts/tests, workflow, staging/backup migration loops, setup-supabase.js, docs.
- Verification: npm ci 0 (0 vulnerabilities), npm audit 0, typecheck 0, lint 0 errors/26 warnings, npm test 52 files / 535 passed / 8 skipped, npm run test:e2e 30/30, npm build 0.
- E2E: durable outbox browser submit, bounded drain worker claimed one task, explicit confirmation, execution API 200 start/completion, Applied state, one submit event, task succeeded, idle shutdown, workerState idle with dispatch configured.
