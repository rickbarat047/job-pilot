# Task Plan — JP-031 Verified Database TLS

## Goal
Enforce strict TLS certificate-chain and hostname verification for every production PostgreSQL connection in JobPilot AI: Node `pg` clients with `rejectUnauthorized: true` plus trusted CA, and libpq tools (`pg_dump`/`pg_restore`) with `sslmode=verify-full`. Local SQLite development and isolated tests remain unaffected. No production access, secrets, deployment, migration, PR merge, or push to main.

## Constraints
- Branch: `jp-025-027-cloud-worker-reliability`; baseline `c6fa07345da141fef1eadc1d2f38bf41ab831f03`; PR #3 open/unmerged.
- Never read/reveal production secrets or connect to production DB.
- No migration application, Vercel changes, deployment, or merge.
- Fail closed when required CA config is missing; never downgrade to `require`/`prefer`/plaintext.
- TDD: real TLS handshake tests using a disposable local CA and test certificates.
- Preserve all existing work; `.planning/` and `backups/` remain untracked.
- Commit `JP-031: enforce verified PostgreSQL TLS` on the feature branch and push only that branch.

## Phases

### Phase 1: Audit all PostgreSQL connection paths — IN_PROGRESS
Search `rejectUnauthorized: false`, `sslmode=require|prefer|disable`, `PGSSLMODE`, `DATABASE_URL`, `new Pool`, `new Client`, `pg_dump`, `pg_restore` across app, routes, cron, worker, setup/maintenance scripts, backup workflow, and test helpers. Record every path.

### Phase 2: Implement strict Node TLS — PENDING
Add verified TLS config helper: production requires TLS, `rejectUnauthorized: true`, hostname verification, explicit trusted CA (`DATABASE_SSL_CA` / `DATABASE_CA_FILE` or equivalent), URL params cannot downgrade. Apply to `db.ts` `getPg()`, backup script `pg` source-count pool, setup scripts, and any other node-postgres clients. Fail closed with sanitized error.

### Phase 3: Secure libpq backup tooling — PENDING
Set `PGSSLMODE=verify-full` for `pg_dump`/`pg_restore`, provide CA via `PGSSLROOTCERT`, strip/override URL `sslmode` so query params cannot downgrade, never log DATABASE_URL. Update backup workflow env accordingly.

### Phase 4: Real TLS tests — PENDING
Disposable local CA, server cert with correct and wrong hostname, untrusted cert, missing CA config, production config cannot disable verification, URL downgrade attempts, backup tooling verification mode. Real handshakes, not just object checks.

### Phase 5: Documentation — PENDING
Document production TLS requirement, CA env config, difference between app and libpq, how to run local TLS tests, troubleshooting chain/hostname errors. No secret values.

### Phase 6: Full verification — PENDING
`npm ci`, `npm audit`, typecheck, lint, `npm test`, `npm run test:e2e`, `npm run build`, TLS-specific tests; inspect diff; confirm no path permits unverified certs.

### Phase 7: Commit and push — PENDING
Stage intended files only, `git diff --cached --check`, commit `JP-031: enforce verified PostgreSQL TLS`, push feature branch, verify remote SHA and PR #3 status.

## Errors Encountered
| Error | Attempt | Resolution |
|-------|---------|------------|
| — | — | None yet |

## Next Step
Audit every PostgreSQL connection path and record findings before editing.
