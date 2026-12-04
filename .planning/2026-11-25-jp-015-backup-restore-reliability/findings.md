# Findings & Decisions — JP-015

## Requirements

User request (verbatim intent): make database backup and restoration reliable, secure, automated and suitable for production in five phases: (1) investigate actual provider and why SQLite is targeted; (2) back up real PostgreSQL securely, never silently fall back to SQLite in production, never print secrets, correct GitHub secrets usage, retention, detect incomplete/corrupt backups, non-zero exits, record timestamps/sizes/verification, protect artifacts; (3) safe restore verification in isolated temporary/disposable DB, checking integrity, schema, essential tables, data consistency, migration compatibility, never touching production; (4) automated tests for missing DATABASE_URL, invalid connection config, backup command failures, empty/corrupt artifacts, successful backup, restore verification, retention policy, secret redaction; (5) final npm test/typecheck/lint/build plus GitHub Actions validation. Do not claim fixed until an actual PostgreSQL backup and isolated restore verification both succeed. Report root cause, files changed, architecture, tests, backup evidence, restore evidence, manual config, blockers. Update OPENCODE_PROJECT_RECOVERY.md and BACKUP.md.

## Research Findings

### Root cause (Verified, 2026-11-25)
- GitHub Actions secrets for `rickbarat047/job-pilot` (metadata only): exactly `APP_URL` (2026-11-13), `CRON_SECRET` (2026-11-04), `WORKER_TOKEN` (2026-11-14). **`DATABASE_URL` and `DATABASE_PATH` do not exist as GitHub secrets.**
- Failed run `45014070187` (2026-11-22T10:46:41Z) log shows:
  - `env: DATABASE_URL: ` (empty), `DATABASE_PATH: ` (empty)
  - `SQLite DB not found at /home/runner/work/job-pilot/job-pilot/data/jobpilot.db`
  - `##[error]Process completed with exit code 1.`
  - Same pattern on runs `43704125994` (2026-11-15), `42469184079` (2026-11-08). All ~18–21s.
- `scripts/backup-db.mjs` selects Postgres only when `DATABASE_URL || POSTGRES_URL` is truthy; otherwise falls back to SQLite, resolving `DATABASE_PATH || './data/jobpilot.db'` relative to cwd. In CI there is no checked-in DB, so the fallback always fails.
- `src/lib/db.ts` `resolveProvider()` already implements the correct production rule: Postgres when `DATABASE_URL || POSTGRES_URL`, hard error in `NODE_ENV=production` when absent, SQLite only in dev/test. The backup script does not share this rule.
- Vercel project `jobpilot-ai` (team `team_3aTSImdsOt29n36JePqZTvQR`) production env includes `DATABASE_URL` (sensitive, id `hPjhlfKImxfJ8htL`, updated 1793641256759), `POSTGRES_URL`, `POSTGRES_URL_NON_POOLING`, Supabase keys. Values never read or printed. Production DB provider is PostgreSQL/Supabase, not SQLite.
- Credential-handling bug in current script: `execSync(\`pg_dump "${pgUrl}" ...\`)` interpolates the connection string into a shell command (leak via process list / quoting hazards).
- No integrity checks, metadata, retention, or artifact protection in current script.
- `.github/workflows/backup.yml`: weekly `0 3 * * 0`, `workflow_dispatch`, ubuntu-latest, 15m timeout, checkout@v4, setup-node@v4 node 24, apt `postgresql-client`, backup step with both secrets, `upload-artifact@v4` retention 30 days. No `permissions`, `concurrency`, or restore verification.

### Files read (source context)
- `.github/workflows/backup.yml` (29 lines)
- `scripts/backup-db.mjs` (57 lines)
- `BACKUP.md` (25 lines)
- `.env.example` (68 lines): local SQLite default, production Supabase section
- `src/lib/db.ts` lines 1–120: `resolveProvider()`, `resolveDbPath()`, `getPg()` with SSL handling
- `src/lib/schema.ts`: SQLite `SCHEMA_SQL` mirroring migration 0001
- `supabase/migrations/`: `0001_schema.sql`, `0002_rls.sql`, `0003_push_subscriptions.sql`, `0004_push_subscriptions_rls.sql`
- Git state: HEAD `77d0f54`, clean except `.planning/`

## Technical Decisions

| Decision | Rationale |
|----------|-----------|
| Postgres-only backup, fail closed without URL | Matches `src/lib/db.ts` production rule; eliminates silent SQLite fallback |
| `pg_dump -Fc` via `PG*` environment variables parsed from URL | Secure, supported, no credentials in argv or logs |
| Manifest JSON with ISO timestamp, size, sha256, source counts, verification result | Required record of timestamps/sizes/verification |
| `pg_restore -l` integrity check + non-empty size + PGDMP magic | Detects empty/corrupted artifacts |
| Isolated GitHub Actions Postgres service + second DB for restore | Real evidence without production writes |
| GitHub artifact retention (default 30d) as primary; opt-in local prune of own files | Satisfies retention without deleting existing backups |

## Issues Encountered

| Issue | Resolution |
|-------|------------|
| `vercel.list_env_vars` unavailable | Used `tools.vercel.filter_project_envs` (metadata only) |
| GitHub Actions lacks DATABASE_URL secret | Confirmed root cause; user must add it manually for production backup job |

## Resources

- Repo: `rickbarat047/job-pilot`
- Failed backup run: `gh run view 45014070187 --repo rickbarat047/job-pilot --log-failed`
- Vercel project `jobpilot-ai`, team `team_3aTSImdsOt29n36JePqZTvQR`
- GitHub workflow id for backup: to be confirmed via `gh workflow list`
- PostgreSQL docs: pg_dump custom format, pg_restore -l, PG* env vars

## Visual/Browser Findings

None.
