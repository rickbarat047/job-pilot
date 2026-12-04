# JP-032 — Safe cleanup in backup-encrypt-cli

## Constraints
- Only touch: scripts/backup-encrypt-cli.mjs, scripts/backup-encryption.mjs,
  src/lib/backup-encryption.test.ts, src/lib/backup-encryption-cli.test.ts
- No commits/pushes/deploys, no production access/secrets, free-only.
- TDD RED -> GREEN. Targeted tests + typecheck only.

## Phases
1. [x] Write failing failure-path tests in src/lib/backup-encryption-cli.test.ts (isolated temp dirs, synthetic files, injected side effects). RED verified: import auto-ran main() and threw; no exported entrypoint.
2. [x] Refactor scripts/backup-encrypt-cli.mjs: export testable `runBackupEncryption(deps)`; select files before validation; wrap validation+operations; safe ownership-certain cleanup; explicit cleanup failure reporting; assert only encrypted artifacts; keep Node crypto checksum; guard auto-run.
3. [x] GREEN: 12/12 new tests pass; 22/22 with existing backup-encryption.test.ts. tsc --noEmit: 0 errors. CLI smoke test (missing recipient, synthetic temp dir): exit 1, 0 files remain.
4. [x] Report exact counts and residual limitations (SIGKILL, unremovable files).
