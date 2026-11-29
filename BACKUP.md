# Database backups

JobPilot production uses **PostgreSQL (Supabase)**. Backups are PostgreSQL-only:
there is deliberately **no SQLite fallback** in the backup path. A missing or
invalid `DATABASE_URL` fails the job with a non-zero exit code.

## Architecture

- `scripts/backup-lib.mjs` — pure, tested helpers for URL validation, credential
  redaction, artifact validation, manifests, retention and restore-safety guards.
- `scripts/backup-db.mjs` — runs `pg_dump --format=custom` through `PG*`
  environment variables (never a DSN in argv), verifies the dump with
  `pg_restore -l`, and writes a JSON manifest with timestamps, size, sha256,
  source row counts and verification status.
- `scripts/verify-backup.mjs` — restores a dump into a **different, non-production
  database** and checks essential tables, row counts, migration-added objects and
  migration compatibility. It requires `RESTORE_VERIFY=1`, refuses
  `NODE_ENV=production`, and refuses a target pointing at the source database.
- `.github/workflows/backup.yml` — weekly production backup job that fails closed
  when the `DATABASE_URL` secret is missing, plus a separate job that proves a real
  PostgreSQL backup and isolated restore using a disposable Postgres service.

Credentials are never printed or written to a manifest. GitHub artifact storage
is the primary retention mechanism (30 days by default); local pruning is opt-in
via `BACKUP_PRUNE=1` and only removes files named `jobpilot-backup-*`.

## Automated backups

Schedule: weekly, Sunday 03:00 UTC. Manual trigger: repo → Actions →
"Database backup" → Run workflow.

Required GitHub Actions secret: **`DATABASE_URL`** (a PostgreSQL connection URL).
`DATABASE_PATH` is no longer used and must not be configured. Artifacts are
named `jobpilot-db-backup-<run_id>` and retained for 30 days. The workflow uses
`permissions: contents: read` and a non-cancelling concurrency group so two
backups cannot overwrite one another.

> Operator action required: add a PostgreSQL `DATABASE_URL` secret to the GitHub
> repository. Until then the production backup job fails closed by design.

### Production TLS (verified)

Production never negotiates an unverified connection. `pg_dump`/`pg_restore` run
with `PGSSLMODE=verify-full` and `PGSSLROOTCERT` pointing at a trusted CA
bundle; node-postgres clients use `rejectUnauthorized: true` with the same CA.
A URL `?sslmode=...` parameter cannot downgrade either path: production accepts
only `verify-full`, rejects `require`/`prefer`/`disable`/`verify-ca`, and fails
closed if the CA cannot be read.

Set **`DATABASE_CA_CERT_PATH`** (or `POSTGRES_CA_CERT_PATH`) to the **path** of a
readable CA certificate file - never the certificate contents. The production
workflow reads this path from the `DATABASE_CA_CERT_PATH` repository variable
and fails closed when it is unset, unreadable or empty. No credential, DSN or
certificate value is written to the repository, workflow, manifest or logs.

Local disposable databases are the deliberate exception: outside production,
`sslmode=disable` is permitted only for local hosts (`127.0.0.0/8`, `::1`,
`localhost`), and `DATABASE_SSL=false` keeps the isolated restore job working.

## Manual backup

```bash
DATABASE_URL="postgres://..." node scripts/backup-db.mjs --out ./backups
```

The script writes two files:

- `jobpilot-backup-<timestamp>.dump` — pg_dump custom-format archive.
- `jobpilot-backup-<timestamp>.dump.manifest.json` — non-sensitive metadata.

Useful environment variables:

| Variable | Meaning | Default |
| --- | --- | --- |
| `DATABASE_URL` / `POSTGRES_URL` | PostgreSQL connection URL (required) | — |
| `DATABASE_SSL=false` | Disable SSL for local disposable DBs only (rejected in production) | SSL required |
| `DATABASE_CA_CERT_PATH` / `POSTGRES_CA_CERT_PATH` | Path to a readable trusted CA bundle (required in production) | — |
| `NODE_ENV=production` | Enforce verify-full TLS and fail-closed CA validation | — |
| `BACKUP_DIR` | Output directory when `--out` is omitted | `./backups` |
| `BACKUP_RETENTION_DAYS` | Local prune window | `30` |
| `BACKUP_PRUNE=1` | Enable local pruning | disabled |

## Isolated restore verification

Never restore into production. Use a disposable database:

```bash
RESTORE_VERIFY=1 \
DATABASE_URL="postgres://...source..." \
RESTORE_VERIFY_URL="postgres://...disposable-target..." \
NODE_ENV=test \
node scripts/verify-backup.mjs \
  --file ./backups/jobpilot-backup-<timestamp>.dump \
  --manifest ./backups/jobpilot-backup-<timestamp>.dump.manifest.json
```

Use a PostgreSQL server at least as new as the `pg_dump` client. Newer clients
emit settings such as `SET transaction_timeout = 0` that older servers reject;
the disposable verification job therefore uses `postgres:17`.

Verification checks: pg_dump magic + size, `pg_restore -l` table of contents,
essential tables from `supabase/migrations/0001_schema.sql` and
`0003_push_subscriptions.sql`, row counts against the manifest, and clean
application of the additive migrations on top of the restored data.

## Supabase (production)

Supabase Pro includes daily backups and point-in-time recovery. These GitHub
backups are an additional, independently restorable copy. To restore manually
into an empty database:

```bash
pg_restore --exit-on-error --no-owner --no-acl \
  --dbname "<disposable-database>" jobpilot-backup-<timestamp>.dump
```

## Verification evidence

GitHub Actions run `45650808073` (commit `ddd0d6c`):

- Client: `pg_dump (PostgreSQL) 18.7`; disposable server: `postgres:17`.
- Real backup produced from a seeded PostgreSQL database:
  `jobpilot-backup-2026-11-25T16-06-09-549Z.dump`, 74,647 bytes,
  sha256 `017e6a343cf96c5c974d4847c573f7f7ce6fcb44665f9fe47f9d917ac5a58932`.
- Isolated restore into a **different** database passed: all 13 essential tables,
  the migration-added `push_subscriptions` table/index, all 13 row-count checks
  (e.g. `users=1`, `candidate_profiles=1`, `push_subscriptions=1`), and clean
  re-application of migrations `0001_schema.sql` and
  `0003_push_subscriptions.sql`.
- The production backup job in the same run failed closed because the
  `DATABASE_URL` secret is not configured. This is the expected guard, not a
  successful production backup. See `OPENCODE_PROJECT_RECOVERY.md` for the full
  record.

## What changed from the old behaviour

- Removed the silent SQLite fallback that caused weekly failures.
- Removed DSN shell interpolation from `pg_dump`.
- Added integrity checks, manifests, non-zero exits, retention and isolated
  restore verification.

## JP-029 � Encrypted production backups (public repository)

The GitHub repository is public, so raw database dumps must never be uploaded as
artifacts. `.github/workflows/backup.yml` now fails closed unless the repository
variable `BACKUP_AGE_RECIPIENT` is set to a valid `age1...` public recipient.

`scripts/backup-db.mjs` creates a pg_dump custom-format `.dump` and manifest as
before. `scripts/backup-encrypt-cli.mjs` then:

1. packages the dump and manifest with `tar -czf`;
2. encrypts the bundle with `age -r "$BACKUP_AGE_RECIPIENT" -o <bundle>.age`;
3. writes and verifies a `.age.sha256` checksum using portable Node crypto;
4. deletes all plaintext files (`.dump`, manifest, `.tar.gz`) on success **and**
   on failure;
5. refuses to exit successfully unless the output directory contains only
   `*.age` and `*.age.sha256`.

The workflow uploads only those two encrypted files. The operator's private age
identity is never stored in the repository, workflow, artifacts or logs. An
offline restore procedure is documented in `docs/RLS_0005_OPERATOR_RUNBOOK.md`.
Production backups remain disabled until `DATABASE_URL` and
`BACKUP_AGE_RECIPIENT` are configured by an authorized operator.
