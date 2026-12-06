import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { affectedRows, all, get, newId, nowIso, run, transaction, type DbClient } from "./db";

/**
 * Native mobile authentication (JP-ANDROID-NATIVE-002).
 *
 * Browser sessions continue to use the HttpOnly cookie in `auth.ts`. Native
 * clients use short-lived opaque access tokens plus rotating refresh tokens.
 * Only SHA-256 token hashes are persisted, so a database leak cannot replay a
 * token. Tokens are never logged or included in error messages.
 */

const ACCESS_PREFIX = "jpa_";
const REFRESH_PREFIX = "jpr_";

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export const MOBILE_ACCESS_TTL_MINUTES = positiveInt(process.env.MOBILE_ACCESS_TOKEN_TTL_MINUTES, 15);
export const MOBILE_REFRESH_TTL_DAYS = positiveInt(process.env.MOBILE_REFRESH_TOKEN_TTL_DAYS, 30);
/**
 * Concurrent/replayed refresh tokens replaced within this window are treated
 * as an ambiguous retry (409, session kept) instead of theft. Reuse after the
 * window revokes the device session.
 */
export const MOBILE_REFRESH_REUSE_GRACE_SECONDS = positiveInt(process.env.MOBILE_REFRESH_REUSE_GRACE_SECONDS, 60);

export class MobileAuthError extends Error {
  status: number;
  constructor(message = "Authentication required.", status = 401) {
    super(message);
    this.name = "MobileAuthError";
    this.status = status;
  }
}

export type MobileUser = {
  id: string;
  email: string;
  name: string;
  createdAt: string;
};

export type MobileAuthContext = {
  user: MobileUser;
  sessionId: string;
  tokenId: string;
};

export type MobileTokenPair = {
  sessionId: string;
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: string;
  refreshExpiresAt: string;
};

export type MobileSessionInfo = {
  id: string;
  deviceName: string;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
};

type TokenRow = {
  id: string;
  session_id: string;
  user_id: string;
  kind: string;
  expires_at: string | Date;
  revoked_at: string | Date | null;
  replaced_by: string | null;
};

/**
 * node-postgres returns TIMESTAMPTZ columns as JavaScript Date objects, while
 * SQLite returns ISO strings. Normalize both and treat unparseable values as
 * already expired (fail closed).
 */
export function timestampMs(value: string | Date | null | undefined): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

export function isExpired(expiresAt: string | Date, nowMs = Date.now()): boolean {
  const expiresMs = timestampMs(expiresAt);
  return expiresMs === 0 || expiresMs <= nowMs;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function generateToken(prefix: string): string {
  return `${prefix}${randomBytes(32).toString("base64url")}`;
}

function expiresInMinutes(minutes: number): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

function expiresInDays(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString();
}

/** Constant-time comparison for equal-length hex digests. */
export function constantTimeHashEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && left.length > 0 && timingSafeEqual(left, right);
}

/** Extract a bearer token; returns null for missing or malformed headers. */
export function parseBearerToken(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer\s+([A-Za-z0-9._~+/-]+=*)$/i.exec(header.trim());
  return match ? match[1] : null;
}

async function insertToken(client: Pick<DbClient, "run">, input: {
  sessionId: string;
  userId: string;
  kind: "access" | "refresh";
  token: string;
  expiresAt: string;
}): Promise<string> {
  const id = newId("mtk");
  await client.run(
    "INSERT INTO mobile_tokens (id, session_id, user_id, kind, token_hash, expires_at, created_at, revoked_at, replaced_by) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL)",
    [id, input.sessionId, input.userId, input.kind, hashToken(input.token), input.expiresAt, nowIso()],
  );
  return id;
}

function pairForSession(sessionId: string, accessToken: string, refreshToken: string, accessExpiresAt: string, refreshExpiresAt: string): MobileTokenPair {
  return { sessionId, accessToken, refreshToken, accessExpiresAt, refreshExpiresAt };
}

/** Create a new device session and issue its first access/refresh token pair. */
export async function createMobileSession(userId: string, deviceName: string): Promise<MobileTokenPair> {
  const sessionId = newId("mds");
  const now = nowIso();
  const accessToken = generateToken(ACCESS_PREFIX);
  const refreshToken = generateToken(REFRESH_PREFIX);
  const accessExpiresAt = expiresInMinutes(MOBILE_ACCESS_TTL_MINUTES);
  const refreshExpiresAt = expiresInDays(MOBILE_REFRESH_TTL_DAYS);

  // The session row and both token rows must commit together: a partial write
  // would leave a session without a usable token pair (or a dangling access
  // token). Only return the pair after the transaction commits successfully.
  await transaction(async (db) => {
    await db.run(
      "INSERT INTO mobile_device_sessions (id, user_id, device_name, created_at, last_seen_at, revoked_at) VALUES (?, ?, ?, ?, ?, NULL)",
      [sessionId, userId, deviceName.trim().slice(0, 120) || "Android device", now, now],
    );
    await insertToken(db, { sessionId, userId, kind: "access", token: accessToken, expiresAt: accessExpiresAt });
    await insertToken(db, { sessionId, userId, kind: "refresh", token: refreshToken, expiresAt: refreshExpiresAt });
  });

  return pairForSession(sessionId, accessToken, refreshToken, accessExpiresAt, refreshExpiresAt);
}

/**
 * Validate a bearer access token. Returns null for any invalid, expired or
 * revoked token; callers must fail closed.
 */
export async function authenticateMobileToken(token: string): Promise<MobileAuthContext | null> {
  if (!token.startsWith(ACCESS_PREFIX)) return null;
  const row = await get<{
    id: string;
    session_id: string;
    user_id: string;
    email: string;
    name: string;
    created_at: string;
  }>(
    `SELECT t.id, t.session_id, t.user_id, u.email, u.name, u.created_at
       FROM mobile_tokens t
       JOIN users u ON u.id = t.user_id
       JOIN mobile_device_sessions s ON s.id = t.session_id
      WHERE t.token_hash = ? AND t.kind = 'access' AND t.revoked_at IS NULL
        AND t.expires_at > ? AND s.revoked_at IS NULL AND u.deleted_at IS NULL`,
    [hashToken(token), nowIso()],
  );
  if (!row) return null;
  return {
    user: { id: row.user_id, email: row.email, name: row.name, createdAt: row.created_at },
    sessionId: row.session_id,
    tokenId: row.id,
  };
}

/** Revoke every token in a device session (reuse detection or logout). */
async function revokeSessionTokens(sessionId: string, revokedAt: string): Promise<void> {
  await run("UPDATE mobile_tokens SET revoked_at = ? WHERE session_id = ? AND revoked_at IS NULL", [revokedAt, sessionId]);
}

/**
 * Rotate a refresh token inside one transaction.
 *
 * Concurrency policy:
 * - One caller wins the conditional consume; its rotation commits atomically.
 * - A concurrent duplicate that loses the race within the grace window gets
 *   409 "retry with the latest token" and keeps the session (ambiguous network
 *   retries must not destroy a legitimate session).
 * - Reuse after the grace window, or of an already-revoked token, is treated as
 *   theft: the device session and all its tokens are revoked.
 */
export async function refreshMobileSession(refreshToken: string): Promise<MobileTokenPair> {
  if (!refreshToken.startsWith(REFRESH_PREFIX)) throw new MobileAuthError("Session expired. Please sign in again.");
  const row = await get<TokenRow>(
    "SELECT id, session_id, user_id, kind, expires_at, revoked_at, replaced_by FROM mobile_tokens WHERE token_hash = ? AND kind = 'refresh'",
    [hashToken(refreshToken)],
  );
  if (!row) throw new MobileAuthError("Session expired. Please sign in again.");

  const nowMs = Date.now();
  const now = nowIso();
  const revokeSession = async () => {
    await run("UPDATE mobile_device_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL", [now, row.session_id]);
    await revokeSessionTokens(row.session_id, now);
  };

  if (row.revoked_at || row.replaced_by) {
    const replacedMs = timestampMs(row.revoked_at);
    const withinGrace = replacedMs > 0 && nowMs - replacedMs <= MOBILE_REFRESH_REUSE_GRACE_SECONDS * 1000;
    if (withinGrace) {
      throw new MobileAuthError("Session was refreshed. Retry with the latest token.", 409);
    }
    await revokeSession();
    throw new MobileAuthError("Session expired. Please sign in again.");
  }
  if (isExpired(row.expires_at, nowMs)) {
    await revokeSession();
    throw new MobileAuthError("Session expired. Please sign in again.");
  }

  const session = await get<{ id: string }>(
    "SELECT id FROM mobile_device_sessions WHERE id = ? AND user_id = ? AND revoked_at IS NULL",
    [row.session_id, row.user_id],
  );
  if (!session) throw new MobileAuthError("Session expired. Please sign in again.");

  const accessToken = generateToken(ACCESS_PREFIX);
  const newRefreshToken = generateToken(REFRESH_PREFIX);
  const accessExpiresAt = expiresInMinutes(MOBILE_ACCESS_TTL_MINUTES);
  const refreshExpiresAt = expiresInDays(MOBILE_REFRESH_TTL_DAYS);
  const newRefreshId = newId("mtk");

  try {
    await transaction(async (db) => {
      // Consume the old token atomically; a concurrent caller cannot also win.
      const rotated = await db.run(
        "UPDATE mobile_tokens SET replaced_by = ?, revoked_at = ? WHERE id = ? AND replaced_by IS NULL AND revoked_at IS NULL",
        [newRefreshId, now, row.id],
      );
      if (affectedRows(rotated) !== 1) {
        const conflict = new Error("refresh_token_rotation_conflict");
        conflict.name = "RefreshRotationConflict";
        throw conflict;
      }
      await insertToken(db, { sessionId: row.session_id, userId: row.user_id, kind: "access", token: accessToken, expiresAt: accessExpiresAt });
      await db.run(
        "INSERT INTO mobile_tokens (id, session_id, user_id, kind, token_hash, expires_at, created_at, revoked_at, replaced_by) VALUES (?, ?, ?, 'refresh', ?, ?, ?, NULL, NULL)",
        [newRefreshId, row.session_id, row.user_id, hashToken(newRefreshToken), refreshExpiresAt, now],
      );
      await db.run("UPDATE mobile_device_sessions SET last_seen_at = ? WHERE id = ?", [now, row.session_id]);
    });
  } catch (error) {
    if (error instanceof Error && error.name === "RefreshRotationConflict") {
      const latest = await get<TokenRow>(
        "SELECT id, session_id, user_id, kind, expires_at, revoked_at, replaced_by FROM mobile_tokens WHERE id = ?",
        [row.id],
      );
      const replacedMs = timestampMs(latest?.revoked_at);
      if (replacedMs > 0 && nowMs - replacedMs <= MOBILE_REFRESH_REUSE_GRACE_SECONDS * 1000) {
        throw new MobileAuthError("Session was refreshed. Retry with the latest token.", 409);
      }
      await revokeSession();
      throw new MobileAuthError("Session expired. Please sign in again.");
    }
    // A storage failure rolled the rotation back; the old token remains valid.
    throw error;
  }

  return pairForSession(row.session_id, accessToken, newRefreshToken, accessExpiresAt, refreshExpiresAt);
}

/** Revoke one device session owned by the user. Returns false if not found/owned. */
export async function revokeMobileSession(sessionId: string, userId: string): Promise<boolean> {
  const now = nowIso();
  const result = await run(
    "UPDATE mobile_device_sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL",
    [now, sessionId, userId],
  );
  if (affectedRows(result) !== 1) return false;
  await revokeSessionTokens(sessionId, now);
  return true;
}

/** List active device sessions for a user, marking the caller's session. */
export async function listMobileSessions(userId: string, currentSessionId: string): Promise<MobileSessionInfo[]> {
  const rows = await all<{ id: string; device_name: string; created_at: string; last_seen_at: string }>(
    "SELECT id, device_name, created_at, last_seen_at FROM mobile_device_sessions WHERE user_id = ? AND revoked_at IS NULL ORDER BY last_seen_at DESC",
    [userId],
  );
  return rows.map((row) => ({
    id: row.id,
    deviceName: row.device_name,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    current: row.id === currentSessionId,
  }));
}
