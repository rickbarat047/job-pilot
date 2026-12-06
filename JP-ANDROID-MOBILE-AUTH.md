# JobPilot Native Mobile Authentication (JP-ANDROID-NATIVE-002)

Backend contract for the native Kotlin + Jetpack Compose Android client. The
existing Next.js web application keeps its HttpOnly cookie session and CSRF
protection unchanged; this is an additive, bearer-token flow.

## Security model

- **Opaque tokens, hashed at rest.** Access tokens (`jpa_…`) and refresh tokens
  (`jpr_…`) are 32 random bytes, base64url encoded, and only their SHA-256
  hashes are stored. A database leak cannot replay a token.
- **Short-lived access tokens.** Default 15 minutes (`MOBILE_ACCESS_TOKEN_TTL_MINUTES`).
- **Rotating refresh tokens.** Default 30 days (`MOBILE_REFRESH_TOKEN_TTL_DAYS`).
  Each refresh replaces the token row atomically (`replaced_by`/`revoked_at`
  conditional update).
- **Reuse detection with a concurrency grace window.** Presenting an
  already-rotated or revoked refresh token revokes the whole device session
  *unless* the replacement happened within `MOBILE_REFRESH_REUSE_GRACE_SECONDS`
  (default 60). Inside that window the API returns `409` so an ambiguous network
  retry or concurrent refresh can retry with the latest token instead of losing
  the session. This does not weaken theft detection: replay after the window
  still revokes.
- **Transactional rotation.** Consuming the old refresh token, inserting the
  replacement access/refresh tokens and updating device activity run in one
  database transaction; any failure rolls back the complete rotation.
- **Timestamp normalization.** PostgreSQL returns `TIMESTAMPTZ` as JavaScript
  `Date` objects while SQLite returns ISO strings; expiry checks normalize both
  and treat unparseable values as expired.
- **No browser Origin requirement.** Native clients send
  `Authorization: Bearer <access token>` and no cookie. `requireApiUser()` and
  the CSRF middleware recognize that header; cookie-authenticated browser writes
  keep the existing same-origin checks. The CSRF middleware is not weakened for
  cookie-only requests.
- **User identity comes from the token row**, never from the request body.
- **Device session isolation.** Listing and revoking sessions always filters by
  the authenticated `user_id`; another user's session id resolves as not found.
- **No secrets in logs or errors.** Error responses are generic and never echo
  tokens. The module performs no logging.
- Token hashes are looked up through a unique index (the comparison is the
  indexed digest lookup); `constantTimeHashEqual()` is available for direct
  digest comparisons.

## Endpoints

All endpoints are under `/api/auth/mobile`. JSON bodies and responses.

### POST `/login`

```json
{ "email": "user@example.com", "password": "…", "deviceName": "Pixel 9" }
```

`deviceName` is optional (max 120 chars). Rate limit: 10 per 15 minutes per IP.

- `200` → `{ user: { id, email, name }, sessionId, accessToken, refreshToken, accessExpiresAt, refreshExpiresAt }`
- `400` invalid input · `401` invalid credentials · `429` rate limited · `503` limiter unavailable

### POST `/register`

```json
{ "name": "Ada", "email": "user@example.com", "password": "…", "deviceName": "Pixel 9" }
```

Rate limit: 5 per 15 minutes per IP.

- `201` → same shape as login
- `400` invalid input · `409` email already registered (mapped from `AuthError`) · `429` · `503`

### POST `/refresh`

```json
{ "refreshToken": "jpr_…" }
```

Rate limit: 30 per 15 minutes per IP.

- `200` → `{ sessionId, accessToken, refreshToken, accessExpiresAt, refreshExpiresAt }`
- `401` unknown, expired, reused or revoked token (the session is revoked on reuse after the grace window or on expiry)
- `409` the token was just rotated by a concurrent request; retry with the latest refresh token
- `400` invalid input · `429` · `503`

### POST `/logout`  `Authorization: Bearer …`

Revokes the current device session and every token in it.

- `200` → `{ "ok": true }` · `401` missing/invalid token

### GET `/sessions`  `Authorization: Bearer …`

- `200` → `{ sessions: [{ id, deviceName, createdAt, lastSeenAt, current }] }` · `401`

### DELETE `/sessions/{id}`  `Authorization: Bearer …`

- `200` → `{ "ok": true }` · `404` unknown or not owned · `401`

### GET `/me`  `Authorization: Bearer …`

Restores the authenticated user after an app restart.

- `200` → `{ user: { id, email, name, createdAt }, sessionId }` · `401`

Existing protected APIs (`/api/jobs`, `/api/applications`, `/api/profile`, …)
accept the same bearer token through `requireApiUser()` with no route changes.

## Database

| Table | Purpose |
|---|---|
| `mobile_device_sessions` | One row per installed app session/device: `id`, `user_id`, `device_name`, `created_at`, `last_seen_at`, `revoked_at` |
| `mobile_tokens` | `id`, `session_id`, `user_id`, `kind` (`access`/`refresh`), `token_hash` (unique), `expires_at`, `created_at`, `revoked_at`, `replaced_by` |

- SQLite: `src/lib/schema.ts` (created at startup).
- PostgreSQL: `supabase/migrations/0010_mobile_auth.sql`.
- RLS: `supabase/migrations/0011_mobile_auth_rls.sql` enables default-deny and
  revokes `anon`/`authenticated`; only the server (table owner) reaches them.
- E2E applies `0010_mobile_auth.sql` to the disposable database.

**Migration numbering:** the uncommitted push-notification work also claims
`0008`/`0009`, so mobile auth uses `0010`/`0011` to avoid a collision regardless
of merge order. Renumbering was done on the mobile-auth branch before merge.

## Android client guidance

- Store tokens with `EncryptedSharedPreferences` / Android Keystore-backed
  storage; never in plain SharedPreferences or logs.
- On `401` from a normal API call: try `/refresh` once; on refresh failure,
  clear tokens and return to login.
- On app start: `/me` to restore the user; if the access token is expired, refresh first.
- Logout must call `/logout` and clear local tokens even if the network call fails.
- No `Origin` header is needed or should be sent.
- **Refresh `409` recovery limitation:** a `409` means the refresh token was just
  consumed by another request. The response intentionally contains **no replacement
  token pair**, so retrying the same old token cannot recover the newest tokens and
  must not be treated as recovery. If the client did not receive the rotated pair
  (for example the response was lost), it must clear local tokens and require the
  user to sign in again. Idempotent refresh-recovery is a future design item.
- Treat `429` as retry-after-backoff and `503` as a temporary server/limiter
  failure; do not clear tokens on either.

## Environment

| Variable | Default | Purpose |
|---|---|---|
| `MOBILE_ACCESS_TOKEN_TTL_MINUTES` | `15` | Access token lifetime |
| `MOBILE_REFRESH_TOKEN_TTL_DAYS` | `30` | Refresh token lifetime |
| `MOBILE_REFRESH_REUSE_GRACE_SECONDS` | `60` | Ambiguous-retry window before replay is treated as theft |
| `MOBILE_AUTH_TEST_DATABASE_URL` | unset | Opt-in loopback PostgreSQL RLS integration test |

No new secrets are required.

## Outstanding risks

- No device attestation / Play Integrity check (future hardening).
- No FCM push delivery yet (Web Push only); notifications are out of scope here.
- Rate limiting depends on the existing limiter and fails closed with `503`.
- Access tokens are validated per request with a database lookup (no cache).
- Refresh recovery is not idempotent: a lost rotation response leaves the client
  with a consumed token and requires reauthentication (documented above).
- The Android client itself is not part of this change; this is backend-only.
