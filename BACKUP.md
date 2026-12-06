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
- `.github/workflows/backup-encryption-check.yml` - pull-request-only check that
  exercises the real encryption CLI with synthetic data and a disposable age
  identity. It never uses production secrets or uploads artifacts.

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

## JP-032 - Pinned age release, PR encryption check, and upload guards

### Pinned age release and checksum verification

Both backup workflows download the **official** `age` release instead of piping an unverified archive into `tar`:

- Asset: `age-v1.3.2-linux-amd64.tar.gz` (age **v1.3.2**, linux/amd64).
- Pinned SHA-256: `cbe24006683f8eb669266162894b9a522a1af52f2665fbc63a4bb032ed26ac10`.

Procedure used in `.github/workflows/backup.yml` and `.github/workflows/backup-encryption-check.yml`:

1. `curl -fLsS --retry 3 --retry-delay 2 -o "$RUNNER_TEMP/age-v1.3.2-linux-amd64.tar.gz" <release URL>` - download to a file, never `curl | tar`.
2. Write `<checksum>  <absolute archive path>` to a `.sha256` file in `$RUNNER_TEMP`.
3. Run `sha256sum -c <checksum file>`. A mismatch exits non-zero **before** extraction and before any binary is executed.
4. Only after a match: `tar -xz -C "$RUNNER_TEMP/age" --strip-components=1 -f <archive>`.
5. Delete the downloaded archive and its checksum file after install, then run `age --version`.

The checksum is pinned in workflow source, so a changed release asset fails the job. No production secret is passed on a command line: `DATABASE_URL` is supplied through `PG*` environment variables by the backup scripts, and `BACKUP_AGE_RECIPIENT` holds only a public `age1...` recipient.

### Encryption CLI: cleanup and failure behaviour

`scripts/backup-encrypt-cli.mjs` (with helpers in `scripts/backup-encryption.mjs`) packages the `.dump` plus manifest using `tar -czf`, encrypts with `age -r <public recipient>`, writes `<bundle>.age` and `<bundle>.age.sha256`, verifies the checksum with Node crypto, then:

- **On success:** deletes the plaintext `.dump`, `.dump.manifest.json` and intermediate `.tar.gz`, and refuses to exit successfully unless the output directory contains only `*.age` and `*.age.sha256`.
- **On failure after the backup pair has been located** (tar, age or checksum failure): deletes the plaintext files plus any partial `.age`/`.sha256`, logs a non-sensitive error and exits 1.
- **On a validation failure before the pair is located** (for example a missing or malformed `BACKUP_AGE_RECIPIENT`): exits 1 without deleting unrelated files. Upload is still prevented because the step fails and the artifact step is gated on `success()`.

Cleanup is best-effort ordinary file deletion (`rmSync(..., { force: true })`), **not** cryptographic erasure. It cannot survive a forced runner termination, machine destruction, or a crash before cleanup runs: plaintext could remain on ephemeral storage. Never rely on cleanup as the only confidentiality control. The upload allow-list (`.age` and `.age.sha256` only) plus the explicit plaintext guard are the controls that keep dumps out of public artifacts.

The production workflow adds a final plaintext guard immediately before `actions/upload-artifact`: any non-`.age`/`.age.sha256` file in `./backups` fails the job. The upload step itself uses `if: success()`, `if-no-files-found: error`, `retention-days: 30`, and uploads only `./backups/*.age` and `./backups/*.age.sha256`. There is deliberately **no `pull_request` trigger** on the production backup workflow.

### Synthetic pull-request encryption check

`.github/workflows/backup-encryption-check.yml` runs on `pull_request` only when backup encryption or workflow files change: `.github/workflows/backup.yml`, this check itself, `scripts/backup-encrypt-cli.mjs`, `scripts/backup-encryption.mjs`, the backup-encryption tests, or `BACKUP.md`. It runs on Ubuntu hosted runners with `permissions: contents: read` and references no production secrets or variables.

The job:

1. Downloads and verifies the same pinned age asset and checksum.
2. Generates a disposable `age` identity with `age-keygen` **in `$RUNNER_TEMP` only**, exports only its public `age1...` recipient, and never uploads or logs the private identity.
3. Writes a synthetic `.dump` and manifest (no production data), runs the real `scripts/backup-encrypt-cli.mjs`, confirms the `.age` and `.age.sha256` files, checks the checksum with `sha256sum -c`, and asserts only the two encrypted files remain.
4. Decrypts with the disposable identity, lists the tar contents, extracts them and `cmp`s both recovered files against the synthetic originals.
5. Exercises two negative cases: a missing recipient (fails closed, no encrypted artifact) and an invalid recipient (encryption fails, no files left behind).
6. Deletes every temporary file in an `if: always()` cleanup step.

There is no `upload-artifact` step in this workflow, so the private identity, synthetic plaintext and decrypted archive are never published as artifacts.

### Operator offline restore requirements

The private age identity is held **offline only** by an authorized operator. It is never stored in the repository, workflows, artifacts, logs or runner environment. To restore:

1. Download only `jobpilot-backup-*.tar.gz.age` and its `.age.sha256` from the GitHub artifact.
2. On an operator-owned machine, verify with `sha256sum -c <file>.age.sha256` (or Node `crypto`) before decrypting.
3. Decrypt with the offline identity: `age -d -i <offline-identity-file> -o <bundle>.tar.gz <encrypted-file>`, then inspect the archive with `tar -tzf` before extracting.
4. Restore into an **empty, disposable** PostgreSQL database (never production): `pg_restore --exit-on-error --no-owner --no-acl --dbname <disposable-database> <dump>`. Use a server at least as new as the `pg_dump` client; see `docs/RLS_0005_OPERATOR_RUNBOOK.md`.
5. Keep the decrypted bundle and identity offline and delete local copies once verification is complete.
