# Cloud browser worker (event-driven)

Production uses an on-demand GitHub Actions worker. The user PC is not part of production.

## Flow
1. A browser-apply task is inserted into `automation_tasks` (status `queued`).
2. The server calls `POST https://api.github.com/repos/rickbarat047/job-pilot/actions/workflows/browser-worker.yml/dispatches` with `{ref:'main'}`.
3. No candidate data, documents or personal information are sent in dispatch inputs.
4. The GitHub runner sends an authenticated heartbeat, atomically claims queued tasks sequentially, and posts truthful results.
5. The runner exits after an idle period (default 35s) or hard maximum runtime (default 480s), posting an offline heartbeat on clean exit.
6. Scheduled workflow execution is a recovery fallback for missed dispatches.
7. At start and at shutdown the runner posts a best-effort execution report (GitHub run id, status, task counters, sanitized error category) to the authenticated worker API using the `x-worker-token` header only.

## Concurrency and queue overflow

The workflow uses a single concurrency group (`browser-worker`) with `cancel-in-progress: false` and `queue: max`. At most one run executes at a time, so a second run can never claim a task already in flight. Up to 100 further dispatches may wait in FIFO order; GitHub cancels arrivals beyond that limit.

`queue: max` is **overflow protection only**, not a substitute for database recovery. A cancelled or lost dispatch does not delete a queued task: the outbox row remains, and the schedule fallback plus a fresh dispatch pick it up. Do not treat a full queue as evidence that work was processed — rely on the outbox and on execution/result records for truth.

## Configuration
- Server-side only: `GITHUB_WORKER_DISPATCH_TOKEN` (fine-grained token, Actions:write on this repo only).
- Existing Actions secrets: `APP_URL`, `WORKER_TOKEN`.
- `GITHUB_API_URL` is for tests/staging only; leave unset in production.

If dispatch fails, the queued task is preserved. A recovery dispatch or scheduled run picks it up. An idle cloud worker is not a failure; health reports `workerDispatchConfigured:true` and keeps heartbeat diagnostics.

## Execution reporting

`src/lib/worker-execution.ts` is the client-side contract for recording each worker run. It sends only a whitelisted body: `workflowRunId` (from GitHub's `GITHUB_RUN_ID`, digits only), `executionStatus` (`starting`/`completed`/`failed`/`cancelled`), `tasksProcessed`, `tasksSucceeded`, `tasksFailed`, a sanitized `errorCategory` enum, and `startedAt`/`completedAt` timestamps. It never sends candidate data, task payloads, raw error messages or tokens. The credential is sent only in an `x-worker-token` header.

The target persistence is the additive `worker_dispatch_outbox` columns owned by another agent (`workflow_run_id`, `execution_status`, `tasks_processed`, `tasks_succeeded`, `tasks_failed`) via an authenticated worker API endpoint. That route lives outside this change's file scope; the helper is therefore exported as a pure builder plus an injectable, safe reporter so the worker can post now and the endpoint can be wired in without changing the worker. A missing endpoint (404) or any reporting error is logged only as a sanitized category and never fails the run.

Reporting is best effort: it records what actually happened. A fatal setup failure (for example an invalid token at the startup heartbeat) or a failed claim produces `executionStatus: failed` with zero task counters — no work is ever invented. A signal mid-run produces `cancelled`. Failed results and unreported results increment `tasksFailed`, never `tasksSucceeded`; an interrupted/submitted application is downgraded to `manual_required` and requires explicit employer confirmation before it can be called applied.

## Local development
Use `npm run test:e2e` or `npm run test:staging` with local fixtures and a fake dispatch endpoint. Never set production credentials locally.

## JP-026 production notes (operator only)

- Apply `supabase/migrations/0006_worker_dispatch_outbox.sql` only after the verified production backup gate.
- Configure server env `GITHUB_WORKER_DISPATCH_TOKEN` (fine-grained token, Actions write on this repo only) and keep existing `APP_URL` / `WORKER_TOKEN` GitHub Actions secrets; never set `GITHUB_API_URL` in production.
- GitHub Actions `concurrency.queue: max` caps pending runs at 100 and is not a substitute for DB outbox recovery.
- Scheduled recovery remains throttled; cron tick and workflow schedule are recovery paths only.

## JP-027 reliability fixes

- Fresh CI E2E provisioning applies migrations 0001–0006 and verifies `worker_dispatch_outbox` before the test run.
- Outbox read failures now map to `outbox_unavailable`; health degrades instead of falsely reporting an idle/healthy worker.
- Dispatch requests include `return_run_details:true`; only a sanitized `workflow_run_id` is captured and associated with the accepted outbox row.
