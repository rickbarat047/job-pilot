# JP-021 — Restore Reliable Production Worker Execution

## Goal
Establish the real root cause of production worker offline status and delayed/absent scheduled runs from actual code and GitHub Actions history, then implement the safest reliable worker architecture and supporting tests without touching production or pushing/deploying without explicit approval.

## Constraints
- Baseline `d1831d65bbec8d296d6d02fdd82b176d3492ea4c` and previous task JP-020; inspect real files/history, do not trust prior reports.
- No production DB/data/secrets/workflow triggers/deployments; no real employers or applications; no emails.
- Do not increase heartbeat freshness to hide failures; do not weaken auth/RLS/approval.
- No `npm audit fix --force`, no forced major upgrades.
- TDD and verification before claims; never print secrets; no fabricated worker success.
- **Do not push or deploy without explicit approval** (overrides standing push preference).

## Decisions
- Architecture A (GitHub scheduled one-shot) vs B (persistent external worker) must be compared with current pricing/constraints evidence before recommending.
- Health check must fail on `degraded`/`error`, malformed JSON, missing config, network errors; HTTP 200 alone is not success.
- Worker identity must be proven by recent authenticated heartbeat; offline workers must be visibly reported.
- Backup/migration gates remain fail-closed; migration 0005 operator-only with verified backup/restore evidence.

## Phases

### Phase 1: Root-cause investigation (in_progress)
- Inspect `.github/workflows/browser-worker.yml`, `worker.yml`, `health-check.yml`, `e2e.yml`, `backup.yml`.
- Inspect `scripts/browser-worker.mjs`, `scripts/scheduler.mjs`, worker routes, heartbeat/locking/recovery, auth.
- Inspect GitHub Actions run history, conclusions, timings, enablement, schedules, concurrency.
- Document which checks require GitHub UI; record evidence in findings.md.

### Phase 2: Architecture comparison and recommendation (pending)
- Compare scheduled one-shot vs persistent external worker (Railway/Render/Fly.io/etc.) on reliability, cost, operations, browser install, restart, heartbeat, secrets, scaling, monitoring.
- Verify current provider pricing/constraints; recommend one with rationale.

### Phase 3: Harden worker process (pending)
- If required, implement container-compatible continuous worker: polling, heartbeat renewal, SIGTERM, bounded retries/backoff, reconnect, lease renewal, expired-lock recovery, duplicate-claim prevention, idempotent results, clear logging, safe shutdown.
- Never mark Applied without explicit confirmation; keep approval-first.

### Phase 4: Correct health monitoring (pending)
- Executable tests (not just text matching) proving HTTP 200 degraded fails, offline worker visible, DB failures detected, malformed JSON/timeouts fail, no secrets/PII in metadata.

### Phase 5: Controlled worker execution proof (pending)
- Local fake employer + Playwright: startup, heartbeat renewal, claim once, explicit confirmation, exactly-once result, duplicate callback harmless, restart, expired-lock recovery, network failure, shutdown.
- Add safe monitoring metadata (last heartbeat, last success, current task, last failure, queue depth, oldest queued age, consecutive failures).

### Phase 6: Backup readiness, verification, docs, delivery (pending)
- Keep backup fail-closed; preserve isolated restore verification; document evidence requirements.
- Full verification: `npm ci`, `npm audit`, typecheck, lint, test, test:e2e, build.
- Update `OPENCODE_PROJECT_RECOVERY.md`, worker deployment guide, final evidence-based report; no production claims from CI alone.

## Next Step
Inspect real workflow files, worker scripts, heartbeat/status endpoints and GitHub Actions history/logs; record concrete evidence in findings.md before any code changes.

## Errors Encountered
| Error | Attempt | Resolution |
|-------|---------|------------|
| — | — | None yet |

## Final evidence

- Architecture: GitHub cron */10 throttled to median 6.75h (75 gaps, 3.27h-10.9h); persistent Fly.io worker recommended; 30m lease unchanged.
- Dockerfile.browser-worker fixed (Playwright 1.65.1, COPY both scripts, non-root); fly.toml added; persistent-worker.mjs + 22 tests; docs/WORKER_DEPLOYMENT.md.
- Verification: npm ci 0, npm audit 0 vulns, typecheck 0, lint 0 errors/26 warnings, npm test 41 files 302 passed/8 skipped, test:e2e 30/30, build 0.
- No production access, no push/deploy without explicit approval.
