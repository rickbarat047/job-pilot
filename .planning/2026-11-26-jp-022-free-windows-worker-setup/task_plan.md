# Task Plan — JP-022 Free-Only Native Windows Worker

## Goal
Make the persistent browser worker reliable using only free infrastructure: an existing Windows PC running native Node.js, Playwright Chromium from the committed lockfile, and Windows Task Scheduler. Fix misleading worker health states, prove worker correctness with disposable tests, align Playwright versions, and document manual Windows installation. No paid hosting, no production access, no real applications or emails.

## Constraints
- Baseline `1976d44`; inspect actual code before changes; do not rewrite working code unnecessarily.
- ₹0 additional infrastructure: no Fly.io, Railway, paid Render/VPS/Docker hosting, no account upgrades, no trials that convert to paid.
- Native Windows only: no Docker Desktop, no WSL, no Vercel architecture change.
- Never register/start Task Scheduler on the actual PC; prepare scripts/docs for manual operator execution.
- Local secrets file must be Git-excluded, permission-restricted, never printed or committed.
- No production DB/secrets/0005 migration/real job applications/real emails; disposable infra only.
- TDD first; no weakened auth/approval/RLS; full verification before completion.
- Commit and push after verified completion (user standing preference).

## Decisions
- Windows Task Scheduler start-on-logon with restart-on-failure; no duplicate processes.
- Playwright version sourced from `package-lock.json`; Chromium installed locally via `npx playwright install chromium`.
- Health must distinguish `online`, `recentlySeen`, `processing`, and expired lease; expired lease is offline.
- GitHub Actions remains CI/E2E/backup and manual `workflow_dispatch` fallback only.
- Oracle Cloud Always Free documented as future option only, never provisioned here.

## Phases

### Phase 1: Inspect JP-021 implementation — IN_PROGRESS
- Read `scripts/persistent-worker.mjs`, `scripts/browser-worker-lib.mjs`, `scripts/browser-worker.mjs`, `Dockerfile.browser-worker`, `fly.toml`, `docs/WORKER_DEPLOYMENT.md`, `src/lib/automation.ts`, worker/health routes, `package.json`, `package-lock.json`.
- Record concrete findings in `findings.md` before edits.

### Phase 2: Native Windows worker deployment scripts — PENDING
- Add PowerShell start/stop scripts, local secrets template, Task Scheduler register/remove scripts, log rotation with no secrets/PII.
- Add `.gitignore` entry for local secrets; document permissions via icacls.

### Phase 3: Health reporting correctness — PENDING
- Fix endpoint/health agreement: expired lease offline, missing heartbeat offline, `recentlySeen` separate, `processing` accurate.
- Add regression tests for all states; never extend lease.

### Phase 4: Worker reliability tests — PENDING
- Fake employer only. Cover startup heartbeat, idle/processing renewal, queue polling, reconnect, auth failure, lease loss, duplicate result, explicit confirmation, SIGTERM/SIGINT, restart after failure.

### Phase 5: Free-first architecture and version alignment — PENDING
- Document Oracle Cloud Always Free limits/ARM concerns without provisioning.
- Align Dockerfile Playwright with lockfile 1.65.1; native Windows uses lockfile.

### Phase 6: Verification, docs, commit/push — PENDING
- Run `npm ci`, `npm audit`, typecheck, lint, test, test:e2e, build; test Windows scripts locally without registering them.
- Update `docs/WORKER_DEPLOYMENT.md` and `OPENCODE_PROJECT_RECOVERY.md`; commit and push.

## Next Step
Inspect the JP-021 worker implementation and health code, record findings, then write the first failing health-state regression test.

## Final evidence

All phases complete. Free-first native Windows worker scripts prepared (dry-run only, not registered on PC); health/worker lease status aligned and tested 4/4; Oracle Always Free research documented (no provisioning); Dockerfile aligned to Playwright 1.65.1. Full verification green: npm ci 0 (0 vulns), npm audit 0, typecheck 0, lint 0 errors/26 warnings, npm test 42 files 306 passed/8 skipped, npm run test:e2e 30/30, build 0. Next: commit/push and final report. No production access.