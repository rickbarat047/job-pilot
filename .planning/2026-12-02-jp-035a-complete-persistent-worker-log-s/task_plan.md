# Task Plan: JP-035A Complete Persistent Worker Log Sanitization

## Goal
Sanitize all worker logging paths so no secrets, credentials, PII, URLs, or raw error messages are ever logged, using a shared allowlisted error categorization approach across both `persistent-worker.mjs` and `browser-worker.mjs`.

## Next Step
Commit and push the verified implementation to the existing feature branch.

## Current Phase
Phase 7

## Phases

### Phase 1: Audit logging paths
- [x] Read persistent-worker.mjs fully (done)
- [x] Read browser-worker.mjs fully (done)
- [x] Read browser-worker-lib.mjs fully (done)
- [x] Read existing worker-logging-redaction.test.ts (done)
- **Status:** complete

### Phase 2: Implement shared sanitizer in browser-worker-lib.mjs
- [x] Add redactError(error): string — returns safe category
- [x] Add redactMessage(message, secrets): string — replaces known secrets
- [x] Export both functions
- **Status:** complete

### Phase 3: Fix persistent-worker.mjs logging
- [x] Replace all diagnostic raw-error calls with sanitized output
- [x] Fix top-level main().catch() fatal handler
- [x] Preserve task result behavior while keeping execution diagnostics out of logs
- [x] Audit download/executor error paths
- **Status:** complete

### Phase 4: Fix browser-worker.mjs logging
- [x] Fix resume download error logging
- [x] Ensure no application URLs in logs
- [x] Fix one-shot fatal and heartbeat/reporting error paths
- **Status:** complete

### Phase 5: Tests
- [x] Rewrite worker-logging-redaction.test.ts to test actual sanitizer
- [x] Test with worker token, connection string, candidate PII, paths, URLs, provider errors
- [x] Verify safe categories remain available
- [x] Exercise real one-shot and persistent worker logging paths
- **Status:** complete

### Phase 6: Full verification
- [x] npm run typecheck
- [x] npm run lint (0 errors; 26 pre-existing warnings)
- [x] npm test (706 passed, 14 skipped)
- [ ] npm run test:e2e (blocked: local PostgreSQL 127.0.0.1:55432 unavailable)
- [x] npm run build
- [x] npm audit (0 vulnerabilities)
- **Status:** complete with E2E environment blocker documented

### Phase 7: Commit and push
- [x] Commit JP-035A (`0ed30098c82caa6d02352841afb10c6d50e7a489`)
- [x] Push to jp-025-027-cloud-worker-reliability
- **Status:** complete; PR #3 remains open

## Key Questions
1. None — approach is clear from task spec

## Decisions Made

| Decision | Rationale |
|----------|-----------|
| Use allowlisted error categories instead of redaction | Task spec explicitly prefers this |
| Shared sanitizer in browser-worker-lib.mjs | Both workers import from there already |

## Errors Encountered

| Error | Attempt | Resolution |
|-------|---------|------------|
| Initial PowerShell append wrote UTF-16 and corrupted browser-worker-lib.mjs | 1 | Restored tracked file and rewrote safely; targeted tests passed |
| Old assertions expected raw 422/401 details | 1 | Updated tests to require http_4xx/auth categories |
| Typecheck could not resolve extensionless `.mjs` import | 1 | Added explicit `.mjs` extension |
| E2E could not connect to 127.0.0.1:55432 | 1 | Documented environment blocker; no DB operation attempted |

## Notes
- Existing worker-logging-redaction.test.ts defines its own helper instead of testing the real one — must be replaced
- persistent-worker.mjs redact() only replaces worker token string
- persistent-worker.mjs line 644 returns raw error message from executeTask catch
- persistent-worker.mjs line 727: fatal handler logs raw error
- browser-worker.mjs line 537: resume download error logs raw message
