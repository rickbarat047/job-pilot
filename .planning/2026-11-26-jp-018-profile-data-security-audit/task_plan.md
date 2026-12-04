# Task Plan — JP-018 Profile & Data Security Audit

## Goal
Fix only concrete, reachable data-security defects in JobPilot AI: profile
picture upload/storage, profile data leaks in APIs/logs, authentication and
session handling, browser-worker document access, and rate limiting. Every fix
must be backed by evidence and automated tests, with no production access.

## Constraints
- Never use the production database, credentials, secrets, user data, employer
  sites, or email services.
- Do not weaken authentication, authorization, approval-first automation, or
  rate limits.
- No production migrations; only the disposable local Postgres cluster.
- Keep the existing unit and E2E suites intact and green.
- Never print secrets; report environment variable names only.
- Standing preference: commit and push after the task is verified, excluding
  `.planning/` internal files.

## Decisions
- Root-cause first (systematic-debugging); write failing tests before fixes.
- Prefer authenticated application routes with strict ownership checks over
  public/static file serving.
- Use existing `transaction()`/conditional-update patterns where atomicity is
  needed.
- Preserve current architecture and APIs; do not redesign the product.

## Phases

### Phase 1: Inventory and evidence gathering
**Status:** complete
- Inspect profile routes, storage helpers, AI document generation, worker
  document route, auth/session helpers, rate limiting, and logging.
- Record concrete reachable vulnerabilities with file/line evidence in
  `findings.md` before proposing fixes.

### Phase 2: Profile picture upload and storage hardening
**Status:** complete
- Restrict MIME/extension, size and dimensions; strip metadata; store outside
  public paths; prevent path traversal; ownership-checked authenticated
  serving; orphan cleanup; build-safe imports.

### Phase 3: Profile data leak remediation
**Status:** complete
- Filter PII from API responses and structured logs; never expose password
  hashes, tokens or raw document content; keep schema consistent.

### Phase 4: Authentication and session hardening
**Status:** complete
- Strong password hashing and timing-safe comparison; unpredictable session
  IDs; secure cookie flags; CSRF; auth rate limits; session fixation and
  invalidation on privilege/password changes.

### Phase 5: Browser worker document access hardening
**Status:** complete
- Worker token plus task scoping and ownership checks; expiry; no enumeration;
  no arbitrary document access; no credential leakage.

### Phase 6: Regression tests and full verification
**Status:** complete
- Tests for cross-user access, malicious uploads, brute force, session
  fixation, path traversal, log redaction and rate limits. Run `npm ci`,
  typecheck, lint, test, build (and E2E if affected).

### Phase 7: Documentation and delivery
**Status:** complete
- Update `OPENCODE_PROJECT_RECOVERY.md`; report root causes, files changed, DB
  changes, tests/results, residual risks and blockers; commit/push when green.

## Next Step
Read the relevant source files, confirm concrete vulnerabilities with evidence,
and write the first failing security regression test before changing code.

## Errors Encountered
| Error | Attempt | Resolution |
|-------|---------|------------|
| — | — | None yet |

## Final Next Step

None. Commit and push JP-018, then deliver the final report with verified evidence.
