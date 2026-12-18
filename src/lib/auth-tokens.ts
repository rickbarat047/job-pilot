import { createHash, randomBytes } from "node:crypto";
import { get, newId, run } from "./db";

/**
 * Single-use auth tokens for password reset (Slice A) and, later, email
 * verification (Slice B). Only the SHA-256 hash of a token is stored -- the
 * same pattern as session tokens in auth.ts -- so a database leak yields no
 * usable links. The raw token exists only in the email link and the confirm
 * request; it must never be logged or written to the audit log.
 */

export type AuthTokenPurpose = "password_reset" | "email_verify";

/** Approved lifetimes: reset links 1 hour, verification links 24 hours. */
export const AUTH_TOKEN_TTL_MS: Record<AuthTokenPurpose, number> = {
  password_reset: 60 * 60 * 1000,
  email_verify: 24 * 60 * 60 * 1000,
};

export function hashAuthToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generateAuthToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashAuthToken(token) };
}

/**
 * Comparable work for the unknown-account path of an enumeration-safe
 * endpoint: generate and hash a token exactly as issuing one would, then
 * discard it. Mirrors the dummy password-hash defence in authenticate().
 */
export function dummyAuthTokenWork(): void {
  generateAuthToken();
}

/**
 * Issue a token for a user + purpose, invalidating every previous unused
 * token for the same user + purpose, and lazily deleting expired/used rows
 * for that user + purpose (no cron dependency, like session cleanup).
 *
 * The invalidate-then-insert pair is not wrapped in transaction(): the
 * security invariant is the atomic claim below, and the SQLite provider's
 * single shared connection cannot nest BEGIN IMMEDIATE under concurrent
 * callers. Two racing issues can therefore both leave a valid token; both
 * links are emailed to the account address, each is single-use, and the next
 * issue invalidates both. Sequential issues always invalidate prior tokens.
 */
export async function issueAuthToken(
  userId: string,
  purpose: AuthTokenPurpose,
  now: Date = new Date(),
): Promise<{ token: string; expiresAt: string }> {
  const nowIsoValue = now.toISOString();
  await run(
    "DELETE FROM auth_tokens WHERE user_id = ? AND purpose = ? AND (used_at IS NOT NULL OR expires_at <= ?)",
    [userId, purpose, nowIsoValue],
  );
  await invalidateAuthTokens(userId, purpose, now);
  const { token, tokenHash } = generateAuthToken();
  const expiresAt = new Date(now.getTime() + AUTH_TOKEN_TTL_MS[purpose]).toISOString();
  await run(
    "INSERT INTO auth_tokens (id, user_id, purpose, token_hash, expires_at, used_at, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)",
    [newId("tok"), userId, purpose, tokenHash, expiresAt, nowIsoValue],
  );
  return { token, expiresAt };
}

/** Mark every unused token for a user + purpose as used (invalidated). */
export async function invalidateAuthTokens(
  userId: string,
  purpose: AuthTokenPurpose,
  now: Date = new Date(),
): Promise<void> {
  await run(
    "UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND purpose = ? AND used_at IS NULL",
    [now.toISOString(), userId, purpose],
  );
}

export interface ClaimedAuthToken {
  id: string;
  userId: string;
}

/**
 * Atomically claim a token: one conditional UPDATE whose predicate carries
 * the hash, the purpose, single-use, and expiry, returning the row only to
 * the caller that won the claim. Unknown, expired, already-used, and
 * wrong-purpose tokens all return null and are indistinguishable to callers.
 * UPDATE ... RETURNING is supported by both SQLite (node:sqlite) and
 * Postgres, and avoids a follow-up SELECT that lazy cleanup could race.
 */
export async function claimAuthToken(
  token: string,
  purpose: AuthTokenPurpose,
  now: Date = new Date(),
): Promise<ClaimedAuthToken | null> {
  if (!token) return null;
  const row = await get<{ id: string; user_id: string }>(
    `UPDATE auth_tokens SET used_at = ?
     WHERE token_hash = ? AND purpose = ? AND used_at IS NULL AND expires_at > ?
     RETURNING id, user_id`,
    [now.toISOString(), hashAuthToken(token), purpose, now.toISOString()],
  );
  if (!row) return null;
  return { id: row.id, userId: row.user_id };
}
