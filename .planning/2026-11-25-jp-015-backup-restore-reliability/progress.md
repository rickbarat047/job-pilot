# Progress Log — JP-015

## Session: 2026-11-25

### Phase 1: Investigation (Root Cause)

- **Status:** complete
- **Started:** 2026-11-25
- Actions taken:
  - Read `.github/workflows/backup.yml`, `scripts/backup-db.mjs`, `BACKUP.md`, `.env.example`, `src/lib/db.ts`, `src/lib/schema.ts`, migration filenames.
  - `gh secret list --repo rickbarat047/job-pilot` (metadata only): only APP_URL, CRON_SECRET, WORKER_TOKEN.
  - `gh run list --workflow backup.yml -L 12`: 3 failures (45014070187, 43704125994, 42469184079).
  - `gh run view 45014070187 --log-failed`: empty DATABASE_URL/DATABASE_PATH; exact `SQLite DB not found at /home/runner/work/job-pilot/job-pilot/data/jobpilot.db`; exit 1.
  - Vercel `filter_project_envs` (metadata only): production DATABASE_URL + POSTGRES_URL/Supabase vars exist; values never read.
  - Root cause confirmed: missing GitHub secret + silent SQLite fallback in backup script.
  - Wrote task_plan.md and findings.md with verified evidence.
- Files created/modified:
  - `.planning/2026-11-25-jp-015-backup-restore-reliability/task_plan.md`
  - `.planning/2026-11-25-jp-015-backup-restore-reliability/findings.md`
  - `.planning/2026-11-25-jp-015-backup-restore-reliability/progress.md`

## Test Results

| Test | Input | Expected | Actual | Status |
|------|-------|----------|--------|--------|
| Failed backup log inspection | run 45014070187 | SQLite fallback error with empty env | Confirmed exact error + empty env | PASS (evidence) |
| GitHub secrets metadata | gh secret list | no DATABASE_URL | Only 3 unrelated secrets | PASS (evidence) |
| Vercel env metadata | filter_project_envs | DATABASE_URL present in production | Present (sensitive, value not read) | PASS (evidence) |

## Error Log

| Timestamp | Error | Attempt | Resolution |
|-----------|-------|---------|------------|
| 2026-11-25 | `vercel.list_env_vars` tool not found | 1 | Used `tools.vercel.filter_project_envs` |
| 2026-11-25 | GitHub dispatch HTTP 502 | 1 | Retried; run 45649095972 created |
| 2026-11-25 | `git fetch/push` hung with no output | 1 | Stopped stalled git processes; retried plain `git push` without fetch |
| 2026-11-25 | CI: `pg_restore: error: one of -d/--dbname and -f/--file must be specified` | 1 | Root cause: PGDATABASE env is not enough for pg_restore; added tested `buildRestoreArgs()` with explicit `--dbname` (database name only, no credentials) |

### Phase 3: Implementation (TDD) — IN PROGRESS

- Wrote failing tests first in `src/lib/backup-lib.test.ts` (24 tests) importing `../../scripts/backup-lib.mjs`.
- Verified RED: `Cannot find module '../../scripts/backup-lib.mjs'` (exit 1).
- Implemented `scripts/backup-lib.mjs` with pure helpers: `parseConnectionUrl`, `buildPgEnv`, `redactSecrets`, `validateBackupArtifact`, `buildManifest`, `backupExitCode`, `executeBackup`, `pruneExpiredBackups`, `assertSafeRestoreTarget`, `evaluateRestoreVerification`, `REQUIRED_TABLES`. Password is non-enumerable on the parsed object; PG* env vars replace DSN argv.
- Verified GREEN: 24/24 passed (`npm test -- src/lib/backup-lib.test.ts`).

## 5-Question Reboot Check

| Question | Answer |
|----------|--------|
| Where am I? | Phase 3 (TDD implementation: backup-lib green; scripts/workflow remaining) |
| Where am I going? | Rewrite backup script + verify script + workflow → Phase 4 evidence → Phase 5 delivery |
| What's the goal? | Reliable, secure, automated PostgreSQL backup + isolated restore verification with real evidence |
| What have I learned? | See findings.md (missing GitHub secret + silent SQLite fallback) |
| What have I done? | Investigation, plan, backup-lib tests RED→GREEN (24/24) |

## Session continuation (2026-11-25)

- Added CLI-level failing tests in `src/lib/backup-scripts.test.ts` (4 tests) for
  fail-closed missing/invalid `DATABASE_URL`, secret redaction on command failure,
  and restore opt-in. Verified RED (4/4 failed for expected reasons).
- Rewrote `scripts/backup-db.mjs`: Postgres-only, `pg_dump --format=custom` via
  `PG*` env (no DSN in argv), source row counts via `pg`, size/magic/sha256 checks,
  `pg_restore -l` TOC validation, manifest, opt-in retention pruning, non-zero exits.
- Added `scripts/verify-backup.mjs`: guardrails (opt-in, non-production, different
  target), restores into isolated target, verifies essential tables, counts and
  migration compatibility.
- Rewrote `.github/workflows/backup.yml`: minimal permissions, concurrency, fail-closed
  production job with 30-day artifact retention, and a disposable-Postgres job that
  seeds data, backs it up and restores it into a second database.
- Fixed JSDoc types in `scripts/backup-lib.mjs` so the test files typecheck.
- **Local verification (all fresh):** `npm test` 25 files / 167 passed / 3 skipped;
  `npm run typecheck` PASS; `npm run lint` 0 errors / 26 pre-existing warnings;
  `npm run build` PASS (5 pre-existing warnings).
- Committed code as `f9357cc` ("JP-015: PostgreSQL-only backups with isolated restore
  verification"); pushed to `origin/main` for GitHub Actions validation.
- Drafted `BACKUP.md` with the verified architecture and manual configuration needs;
  final evidence entries and `OPENCODE_PROJECT_RECOVERY.md` changelog pending the
  GitHub Actions run result.

## 5-Question Reboot Check (updated)

| Question | Answer |
|----------|--------|
| Where am I? | Phase 4 (GitHub Actions validation running; docs evidence pending) |
| Where am I going? | Read workflow run logs → record real backup/restore evidence → final docs + report |
| What's the goal? | Reliable, secure, automated PostgreSQL backup + isolated restore verification with real evidence |
| What have I learned? | Root cause = missing GitHub secret + silent SQLite fallback; production backup job must fail closed |
| What have I done? | Lib + CLI tests RED→GREEN, scripts/workflow rewritten, full local suite/typecheck/lint/build green, code pushed as f9357cc |

## Final evidence (2026-11-25)

- GitHub Actions run `45650808073` on commit `ddd0d6c`:
  - Isolated restore job PASSED. `pg_dump 18.7`; disposable server `postgres:17`.
  - Backup: `jobpilot-backup-2026-11-25T16-06-09-549Z.dump`, 74,647 bytes,
    sha256 `017e6a343cf96c5c974d4847c573f7f7ce6fcb44665f9fe47f9d917ac5a58932`.
  - Restore into a different database verified 13 essential tables,
    `push_subscriptions` migration object, 13 row-count checks and clean
    re-application of migrations 0001 + 0003.
  - Production backup job FAILED CLOSED as designed (no `DATABASE_URL` secret).
- Two CI-only fixes were made after earlier failed runs and verified: explicit
  `--dbname` for `pg_restore`, and server/client version alignment.
- Final local verification: `npm test` 25 files / 168 passed / 3 skipped;
  typecheck PASS; lint 0 errors / 26 pre-existing warnings; build exit 0.
- All 5 plan phases marked complete and re-attested; only operator action remains
  (add PostgreSQL `DATABASE_URL` secret to GitHub and re-run for production proof).
