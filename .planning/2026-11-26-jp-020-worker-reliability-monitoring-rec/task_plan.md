# Task Plan — JP-020 Worker Reliability, Security and Production Monitoring Recovery

## Goal
Inspect the actual current code and GitHub Actions history (do not assume prior reports), then restore reliable worker scheduling, fix the Playwright version mismatch, remove all worker credentials from request bodies, make health monitoring truthful, produce real worker-execution evidence, and preserve backup/migration readiness — using only disposable/test infrastructure and never touching production.

## Constraints
- Baseline: `0b8efcc9df64cf32c0f264f29e49e3aad002282e`; inspect actual repo state and CI history first.
- No production DB, secrets, migrations (including 0005), deployments, real job applications, real employers, or real emails.
- Do not hide failures by increasing heartbeat freshness or weakening auth/RLS.
- No `npm audit fix --force`; no unnecessary major upgrades.
- Never print or expose credentials.
- TDD: write failing security/regression test before implementation.
- **No push or deploy without explicit approval** (overrides standing push preference). Commit locally is acceptable; ask before push.
- Final verification: `npm ci`, `npm audit`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e`, `npm run build`; validate workflow files and scheduling assumptions.

## Decisions
- Use `npm ci` with committed lockfile in workflows; cache key tied to lockfile/resolved Playwright version.
- Header-only worker auth via `x-worker-token` or `Authorization: Bearer`; body tokens rejected at API boundary.
- Health check must parse JSON and fail on `degraded`/`error`, not only non-200.
- Real worker evidence requires queued → claimed once → browser submit against fake local employer → explicit confirmation → recorded once → duplicate callbacks harmless → expired-lock recovery.
- Backup workflow stays fail-closed Postgres-only with isolated restore verification; operator-only migration steps documented, never executed here.

## Phases

### Phase 1: Inspect baseline and worker scheduling evidence
**Status:** complete
- [ ] Read actual workflow files, worker scripts, heartbeat/status code, recent GitHub Actions runs and enablement state.
- [ ] Determine why scheduled runs stopped; document exact manual GitHub UI checks if settings are inaccessible.
- [ ] Compare scheduled one-shot worker vs persistent external worker; recommend safest option before architecture change.

### Phase 2: Fix Playwright version mismatch in CI
**Status:** complete
- [ ] Replace explicit `playwright@1.49.0` install with `npm ci` + committed lockfile.
- [ ] Install matching Chromium via `npx playwright install chromium --with-deps`.
- [ ] Tie cache key to package-lock/resolved Playwright version; add mismatch regression check; run `npm audit`.

### Phase 3: Remove worker credentials from request bodies
**Status:** complete
- [ ] Audit every worker client/endpoint for tokens in JSON bodies.
- [ ] Keep header-only auth; reject body-only auth; scrub logs/screenshots/errors.
- [ ] TDD tests inspect outbound headers and serialized bodies; auth failure and success cases.

### Phase 4: Fix false-green health monitoring
**Status:** complete
- [ ] Health-check workflow must parse JSON and fail on degraded/error/malformed/timeout/non-200.
- [ ] Include failing component statuses; require database+authentication healthy; offline worker unhealthy for browser automation.
- [ ] TDD test proves HTTP 200 degraded cannot pass.

### Phase 5: Real worker execution evidence and safe monitoring metadata
**Status:** complete
- [ ] Controlled fake-employer test proving claim once, browser submit, explicit confirmation, result recorded once, duplicates harmless, expired-lock recovery, failed callbacks fail workflow.
- [ ] Expose safe monitoring metadata (heartbeat, last success, current task, last failure, queue depth, oldest queued age, consecutive failures) without PII/secrets.

### Phase 6: Backup/migration readiness, verification, docs, delivery
**Status:** complete
- [ ] Preserve fail-closed backup workflow and isolated restore verification; add evidence requirements to operator docs.
- [ ] Run full verification suite and workflow-file validation.
- [ ] Update `OPENCODE_PROJECT_RECOVERY.md`; report root causes, changes, tests, blockers, operator-only steps. Ask before any push/deploy.

## Next Step
Inspect the actual current code and GitHub Actions history first: workflow enablement/schedules, recent run timelines, worker scripts, heartbeat/status endpoints, and health-check workflow. Record concrete evidence in `findings.md` before any code change.


## Final evidence

- All phases complete. Local verification: npm ci 0, npm audit 0 vulnerabilities, typecheck 0, lint 0 errors/26 warnings, npm test 40 files/280 passed/8 skipped, test:e2e 30/30 (after restarting local disposable Postgres), build 0.
- Fixes: header-only worker claim body, browser-worker workflow npm ci + lockfile-keyed Playwright cache, health check JSON-aware degraded/error failure.
- Next step: none; operator-only GitHub UI checks and migration/backup actions remain outside agent scope. DO NOT push/deploy without explicit approval.
