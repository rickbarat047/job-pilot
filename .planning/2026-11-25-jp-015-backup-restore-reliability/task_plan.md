# Task Plan: JP-015 Backup and Restore Reliability

## Goal

Make JobPilot's database backup and restoration reliable, secure, automated and production-suitable: back up the real PostgreSQL/Supabase database, verify every backup by restoring it into an isolated disposable database, and prove both success paths with real evidence before claiming JP-015 complete.

## Next Step

Only remaining action is the user's manual configuration: add a PostgreSQL `DATABASE_URL`
secret to the GitHub repository, then re-run the workflow to prove a production backup.
All code, docs and verification evidence are complete.

## Current Phase

Phase 5 — Delivery (evidence collected; production secret is an operator blocker)

## Phases

### Phase 1: Investigation (Root Cause)

- [x] Read workflow, backup script, BACKUP.md, db.ts, schema.ts, migrations, .env.example
- [x] Read failed GitHub Actions run log (exact error and empty env values)
- [x] Confirm GitHub Actions secrets metadata (no DATABASE_URL / DATABASE_PATH)
- [x] Confirm Vercel production has DATABASE_URL / POSTGRES_URL (metadata only, values never read)
- [x] Confirm available PostgreSQL tooling for real isolated restore evidence (none local: no psql/pg_dump/docker; CI Postgres service is the proof environment)
- [x] Document findings in findings.md
- **Status:** complete

### Phase 2: Design & Decisions

- [x] Treat user's five-phase spec as the approved design (no Q&A round)
- [x] Record implementation calls: pg_dump custom format via env vars (no shell interpolation), GitHub artifact retention as primary retention, local prune opt-in, CI Postgres service for isolated restore proof
- [x] Define safety guards: no production writes, no secret printing, no SQLite fallback in production
- **Status:** complete

### Phase 3: Implementation (TDD)

- [x] Write failing tests first for backup library helpers (missing/invalid URL, redaction, artifact validation, retention, manifest, restore verification)
- [x] Implement `scripts/backup-lib.mjs` with pure, tested helpers
- [x] Rewrite `scripts/backup-db.mjs`: Postgres-only, secure env-based pg_dump, manifest + verification, non-zero exits
- [x] Add `scripts/verify-backup.mjs`: isolated restore, schema/table/data/migration checks
- [x] Rewrite `.github/workflows/backup.yml`: fail-closed production job + isolated CI verification job, minimal permissions, concurrency, retention
- [x] Update `.env.example` and `BACKUP.md` documentation
- **Status:** complete

### Phase 4: Verification Evidence

- [x] Run targeted tests (watch RED then GREEN), full npm test, typecheck, lint, build
- [x] Obtain real PostgreSQL backup evidence (CI seeded DB, 74,647 bytes)
- [x] Obtain isolated restore verification evidence (never production; run 45650808073)
- [x] Validate backup workflow in GitHub Actions
- **Status:** complete

### Phase 5: Delivery

- [x] Update OPENCODE_PROJECT_RECOVERY.md and BACKUP.md with verified results
- [x] Produce final report: root cause, files, architecture, tests, backup evidence, restore evidence, manual config, blockers
- [x] Only mark JP-015 complete if all evidence exists (real backup + isolated restore both succeeded)
- **Status:** complete

## Key Questions

1. Where will the isolated restore proof run? → Answer: GitHub Actions `postgres` service container (disposable), with a second database for restore; no production data or schema touched.
2. How is production backup wired without printing secrets? → Answer: user adds `DATABASE_URL` as a GitHub Actions secret; workflow injects it as env only; script parses it into `PG*` env vars for pg_dump.
3. What is the retention mechanism? → Answer: GitHub artifact `retention-days` (default 30) is primary; script-local pruning is opt-in and limited to its own output directory/prefix.

## Decisions Made

| Decision | Rationale |
|----------|-----------|
| Postgres only in backup script; no silent SQLite fallback | Production uses Supabase Postgres; SQLite fallback caused the CI error and would lose data |
| Pass connection via `PG*` env vars, never as argv/interpolated shell string | Avoids credential leakage through process list and shell quoting bugs |
| Custom-format `pg_dump` (`-Fc`) + `pg_restore -l` integrity check | Supported, compact, verifiable archive format |
| Isolated CI Postgres service for restore proof | Real PostgreSQL evidence without touching production |
| GitHub artifact retention as primary retention | Encrypted at rest, access limited to repo maintainers, no manual deletion of existing backups |

## Errors Encountered

| Error | Attempt | Resolution |
|-------|---------|------------|
| `vercel.list_env_vars` tool not found | 1 | Used `tools.vercel.filter_project_envs` instead |
| GitHub dispatch HTTP 502/500 | 1–3 | Retried; eventually used `gh api .../dispatches` |
| `git fetch/push` hung; remote `Internal Server Error` | 1–2 | Retried plain push without fetch until accepted |
| CI: `pg_restore` required explicit `-d/--dbname` | 1 | Added tested `buildRestoreArgs()` helper |
| CI: `unrecognized configuration parameter "transaction_timeout"` | 1 | Used `postgres:17` service to match newer `pg_dump` client |

## Notes

- Never print secret values; metadata only (names, timestamps, types).
- No production data changes, migrations, secret rotation, or deploys without explicit approval.
- Filesystem planning dir is the durable record; update after every phase.
