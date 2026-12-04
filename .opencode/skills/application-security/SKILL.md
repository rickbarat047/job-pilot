---
name: Application Security (JobPilot)
description: Use for security-sensitive changes in JobPilot AI - authentication, authorization, worker tokens, rate limits, path ownership, deletion safety, secret hygiene, and log redaction.
---

# Application Security — JobPilot AI

## Authentication and origin
- Sessions (`src/lib/auth.ts`) use scrypt password hashes and opaque 32-byte tokens stored only as SHA-256 hashes. Cookie is HttpOnly, SameSite=Lax, `secure` in production. Session fixation is prevented by deleting the prior token's session before issuing a new one.
- Use `requireApiUser()` in Route Handlers; never trust a client-supplied user id. `getSessionUser()` filters `deleted_at IS NULL` and expired sessions.
- Call `assertSameOrigin(request)` for every cookie-authenticated mutation. It fails closed on missing/invalid `origin`/`host` and rejects cross-site hosts not matching `APP_URL`.
- Worker auth (`src/lib/worker-auth.ts`) is header-only (`x-worker-token` or `Authorization: Bearer`), compared with `timingSafeEqual`. Body tokens are rejected. In production an unconfigured token fails closed.

## Authorization and workflow integrity
- `src/lib/permissions.ts`: `getPermissions()` → `evaluatePermission()` / `assertPermission()`. Autonomy levels 1–4 gate actions; `acceptOffers` is permanently `"never"`; sensitive actions require approval.
- Application state transitions must go through `assertTransition()` / `canTransition()` — do not write arbitrary state updates from a route.

## Input, limits, and unsafe paths
- Parse all request bodies with `zod`; return generic 400 messages. `AuthError` carries its intended status; never return raw exception text.
- Rate limiting (`src/lib/rate-limit.ts`) uses `checkRateLimit(key, limit, windowMs)`. When the limiter is unavailable, fail closed with 503 (see `src/app/api/auth/login/route.ts` and `register/route.ts`).
- Storage references must be validated twice: `validateStorageKey()` (`src/lib/storage.ts`) for the key, plus an ownership check for the `users/<userId>/` prefix. Ownership failures are **preconditions**, not entries to drop: abort before any irreversible action.
- Account deletion pattern (verified in OPENCODE-001): audit every candidate path first; if any non-empty reference is unsafe, log a sanitized audit event and return 503 before deleting any file or row; perform the hard delete; clear the session best-effort in its own `try/catch` so a cookie failure cannot turn a completed deletion into an error.

## Secrets and logs
- Never commit `.env*`, tokens, private keys, or real credential values. `.env`, `.env.local`, `.env.*.local`, `data/`, `storage/`, `backups/`, and worker-local config are gitignored.
- Stage explicit file paths with `git add <path>` — never `git add -A` — and review the diff for secrets before committing.
- Log sanitized, structured messages (`[account-cleanup] ...` with `userId`/path lists, not raw errors). Worker logs are redacted (`src/lib/worker-logging-redaction.test.ts`). Security tests must assert that no raw exception text leaks into HTTP responses.

## Tests
Security regressions belong in `src/lib/*.security.test.ts`. Cover both the happy path and the fail-closed path, and assert that no destructive side effect occurred on failure. Run `npm.cmd test -- <file>` then the full suite before claiming a fix.
