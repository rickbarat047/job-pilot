# Mobile Authentication Hardening (JP-ANDROID-NATIVE-003)

Focused security/reliability review of the native mobile authentication added in
`bc48682`. No rewrite; only the identified issues were fixed.

## Findings and fixes

### 1. PostgreSQL `TIMESTAMPTZ` expiry bug (fixed)

`refreshMobileSession()` compared `row.expires_at <= now` in JavaScript.
node-postgres returns `TIMESTAMPTZ` columns as `Date` objects, while SQLite
returns ISO strings. `Date <= "ISO string"` coerces to a number versus `NaN` and
is always false, so **expired refresh tokens from PostgreSQL would have been
accepted**.

- Fix: `timestampMs()` normalizes `Date`/string values; `isExpired()` fails
  closed for unparseable or missing timestamps.
- Tests: expired/future PostgreSQL `Date` rows, expired SQLite string, garbage
  and null values.

### 2. Non-transactional rotation (fixed)

Rotation previously used sequential writes. It now runs inside `transaction()`
(`src/lib/db.ts`), which uses `BEGIN … COMMIT/ROLLBACK` on PostgreSQL and
`BEGIN IMMEDIATE` on SQLite:

1. atomically consume the old refresh token (conditional update),
2. insert the replacement access token,
3. insert the replacement refresh token,
4. update device `last_seen_at`.

Any failure rolls back the whole rotation, leaving the old token valid. The
access/refresh token generation happens before the transaction; nothing is
returned unless the commit succeeds.

### 3. Concurrency and replay policy (defined and tested)

| Situation | Behavior |
|---|---|
| One of two concurrent refreshes wins | Winner rotates and commits |
| Loser conflicts within `MOBILE_REFRESH_REUSE_GRACE_SECONDS` (default 60) | `409` “Session was refreshed. Retry with the latest token.”; session kept |
| Replay of a rotated/revoked token after the grace window | Device session and all tokens revoked; `401` |
| Expired refresh token | Device session revoked; `401` |
| Storage failure during rotation | Transaction rolls back; old token stays valid; no revocation |
| Unknown/malformed token | `401`, no database write |

Rationale: a replayed token inside the grace window is most likely an ambiguous
network retry or a duplicate app refresh; destroying the session there is
user-hostile and does not improve theft detection, because a stolen token used
after the window still revokes the family. Reuse detection was **not** weakened
outside the window.

### 4. Migration collision (resolved)

The uncommitted push-notification work in `G:\job ai` uses
`0008_push_event_deliveries.sql` / `0009_push_event_deliveries_rls.sql`. The
mobile-auth branch's target (`opencode/jobpilot-continuation-20261203`) only has
`0001`–`0007`, but merging both features would have produced duplicate numbers.

- Renamed (via `git mv`) to `0010_mobile_auth.sql` and `0011_mobile_auth_rls.sql`.
- No other feature's migration was touched.
- `scripts/e2e/run.mjs` now applies `0010_mobile_auth.sql` to the disposable
  PostgreSQL database; the schema test reads the new names.

### 5. PostgreSQL RLS integration verification (added, opt-in)

`src/lib/mobile-auth-rls.test.ts` runs only when
`MOBILE_AUTH_TEST_DATABASE_URL` points at a loopback disposable database (same
pattern as `rls-validation.test.ts`). Inside one transaction that is always
rolled back, it:

- applies `0001_schema.sql`, `0010_mobile_auth.sql`, `0011_mobile_auth_rls.sql`,
- asserts RLS is enabled on both mobile tables,
- asserts `anon` and `authenticated` are denied direct access,
- asserts the owner/application connection can still read and write,
- asserts existing `users`/`sessions` tables remain usable.

## Verification actually performed

| Check | Result |
|---|---|
| Focused mobile-auth tests | 35 passed |
| Full suite | see final report |
| Typecheck / lint / build | see final report |
| PostgreSQL RLS integration | **Not run locally**: this machine has no PostgreSQL/WSL/Docker (verified in an earlier discovery). The test compiles and is skipped unless a disposable database URL is supplied; CI's PostgreSQL service can run it. |
| Disposable PostgreSQL E2E | **Not run locally** for the same reason. |

## Remaining risks

- No Play Integrity / device attestation.
- No FCM push channel.
- Access tokens are validated with a per-request database lookup.
- The grace window is a policy trade-off; tune with `MOBILE_REFRESH_REUSE_GRACE_SECONDS`.
- RLS behavior is verified only when a disposable PostgreSQL is available.
- Migration numbers `0008`/`0009` remain reserved for the unmerged push work.
