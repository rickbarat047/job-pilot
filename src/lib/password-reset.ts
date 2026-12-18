import { createHash } from "node:crypto";
import { assertSameOrigin, audit, AuthError, normalizeEmail } from "./auth";
import { claimAuthToken, dummyAuthTokenWork, hashAuthToken, invalidateAuthTokens, issueAuthToken } from "./auth-tokens";
import { affectedRows, get, nowIso, run } from "./db";
import { hashPassword, validatePasswordStrength } from "./password";
import { checkRateLimit } from "./rate-limit";
import { sendSystemEmail } from "./transactional-email";

/**
 * Password reset flow (Slice A, backend only; the /reset-password page is
 * Slice C, so emailed links land on a page that does not exist yet).
 *
 * Enumeration safety: requestPasswordReset never reveals whether an account
 * exists -- the route returns one constant response for known, unknown,
 * deleted, and rate-limited emails alike, and the unknown path does
 * comparable token-generation work. Confirm returns one generic error for
 * unknown, expired, used, wrong-purpose, and rate-limited tokens.
 *
 * Mail goes only through sendSystemEmail (Resend). User-connected SMTP and
 * demo mode are never used here, and an unconfigured Resend or invalid
 * APP_URL means no mail is sent and a loud server-side error is logged --
 * never a fake success, and never with the token or account email in the log.
 */

// Per-email limits are the reliable control until audit blocker B3 (client
// IP identity) is fixed: clientIp() returns "local" for everyone unless
// TRUST_PROXY_HEADERS is set behind a trusted proxy, which makes the per-IP
// bucket global. The per-IP cap is therefore deliberately generous -- it is
// defence in depth once B3 lands, not the primary control, and must not lock
// out every user while it is still a shared bucket.
export const PASSWORD_RESET_EMAIL_HOUR_LIMIT = 3;
export const PASSWORD_RESET_EMAIL_DAY_LIMIT = 5;
export const PASSWORD_RESET_IP_HOUR_LIMIT = 20;
export const PASSWORD_RESET_CONFIRM_IP_HOUR_LIMIT = 10;
export const PASSWORD_RESET_CONFIRM_TOKEN_HOUR_LIMIT = 10;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function emailBucketId(normalizedEmail: string): string {
  // Hash the email so rate-limit stores (Redis / in-memory) never hold
  // account email addresses.
  return createHash("sha256").update(normalizedEmail).digest("hex");
}

export function passwordResetEmailHourKey(normalizedEmail: string): string {
  return `password-reset:email-hour:${emailBucketId(normalizedEmail)}`;
}

export function passwordResetEmailDayKey(normalizedEmail: string): string {
  return `password-reset:email-day:${emailBucketId(normalizedEmail)}`;
}

export function passwordResetIpKey(ip: string): string {
  return `password-reset:ip:${ip}`;
}

export function passwordResetConfirmIpKey(ip: string): string {
  return `password-reset-confirm:ip:${ip}`;
}

export function passwordResetConfirmTokenKey(token: string): string {
  return `password-reset-confirm:token:${hashAuthToken(token).slice(0, 16)}`;
}

/**
 * Same-origin check for the reset routes. assertSameOrigin throws a 500 when
 * APP_URL is malformed, but a misconfigured APP_URL must not turn the
 * enumeration-safe request endpoint into a distinguishable error (or break
 * confirm, which does not need APP_URL). In that one case, fall back to
 * comparing the Origin host with the Host header directly, so CSRF defence
 * is preserved while the response stays generic.
 */
export function assertPasswordResetSameOrigin(request: Request): void {
  try {
    assertSameOrigin(request);
  } catch (error) {
    if (!(error instanceof AuthError) || error.status !== 500) throw error;
    const origin = request.headers.get("origin");
    const host = request.headers.get("host");
    let originHost = "";
    try {
      originHost = origin ? new URL(origin).host : "";
    } catch {
      originHost = "";
    }
    if (!originHost || !host || originHost !== host) {
      throw new AuthError("Cross-site request blocked.", 403);
    }
  }
}

/** Shared by the email-verification routes (Slice B), which need the same
 * enumeration-safe same-origin behaviour. */
export const assertAuthTokenSameOrigin = assertPasswordResetSameOrigin;

/**
 * Validated base URL for reset links, built only from APP_URL -- never from
 * request Host/Origin headers (host-header poisoning would put an attacker
 * domain in reset emails). Returns null when APP_URL is unset, malformed,
 * carries credentials/query/fragment, or is not https in production.
 */
export function validatedAppBaseUrl(): string | null {
  const raw = process.env.APP_URL?.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (process.env.NODE_ENV === "production" && url.protocol !== "https:") return null;
  if (url.username || url.password || url.search || url.hash) return null;
  return raw.replace(/\/+$/, "");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export interface PasswordResetRequestOutcome {
  /** Internal only -- the route response is identical either way. */
  sent: boolean;
}

export async function requestPasswordReset(
  emailInput: string,
  ip: string,
): Promise<PasswordResetRequestOutcome> {
  const email = normalizeEmail(emailInput);

  const hourLimit = await checkRateLimit(
    passwordResetEmailHourKey(email),
    PASSWORD_RESET_EMAIL_HOUR_LIMIT,
    HOUR_MS,
  );
  const dayLimit = hourLimit.ok
    ? await checkRateLimit(passwordResetEmailDayKey(email), PASSWORD_RESET_EMAIL_DAY_LIMIT, DAY_MS)
    : hourLimit;
  // Only spend the (currently possibly global, see B3) per-IP bucket on
  // requests that pass the per-email limits, so flooding one victim's email
  // cannot exhaust the shared IP bucket and block everyone else's resets.
  const ipLimit =
    hourLimit.ok && dayLimit.ok
      ? await checkRateLimit(passwordResetIpKey(ip), PASSWORD_RESET_IP_HOUR_LIMIT, HOUR_MS)
      : hourLimit;
  if (!hourLimit.ok || !dayLimit.ok || !ipLimit.ok) {
    if (hourLimit.unavailable || dayLimit.unavailable || ipLimit.unavailable) {
      console.error(
        "[password-reset] rate limiting is unavailable; reset email not sent. Check the Upstash rate-limit configuration.",
      );
    }
    dummyAuthTokenWork();
    return { sent: false };
  }

  const baseUrl = validatedAppBaseUrl();
  if (!baseUrl) {
    console.error(
      "[password-reset] APP_URL is unset or invalid; reset email not sent. Set APP_URL to the public https origin.",
    );
    dummyAuthTokenWork();
    return { sent: false };
  }

  const user = await get<{ id: string; email: string; deleted_at: string | null }>(
    "SELECT id, email, deleted_at FROM users WHERE email = ?",
    [email],
  );
  if (!user || user.deleted_at) {
    dummyAuthTokenWork();
    return { sent: false };
  }

  const { token } = await issueAuthToken(user.id, "password_reset");
  const link = `${baseUrl}/reset-password?token=${encodeURIComponent(token)}`;
  const result = await sendSystemEmail({
    to: user.email,
    subject: "Reset your JobPilot password",
    text: [
      "We received a request to reset your JobPilot password.",
      "",
      `Reset your password: ${link}`,
      "",
      "This link expires in 1 hour and can be used once.",
      "If you did not request this, you can ignore this email -- your password will not change.",
    ].join("\n"),
    html: [
      "<p>We received a request to reset your JobPilot password.</p>",
      `<p><a href="${escapeHtml(link)}">Reset your password</a></p>`,
      "<p>This link expires in 1 hour and can be used once.</p>",
      "<p>If you did not request this, you can ignore this email -- your password will not change.</p>",
    ].join("\n"),
  });
  if (!result.ok) {
    console.error(
      "[password-reset] system email send failed; reset email not delivered. Check RESEND_API_KEY and EMAIL_FROM configuration.",
    );
  }
  try {
    await audit(user.id, "account.password_reset_requested", "user", user.id, { sent: result.ok }, ip);
  } catch {
    console.error("[password-reset] failed to write password-reset request audit event.");
  }
  return { sent: result.ok };
}

export type PasswordResetConfirmOutcome =
  | { ok: true }
  | { ok: false; kind: "invalid" }
  | { ok: false; kind: "weak_password"; message: string };

export async function confirmPasswordReset(
  token: string,
  newPassword: string,
  ip: string,
): Promise<PasswordResetConfirmOutcome> {
  const ipLimit = await checkRateLimit(
    passwordResetConfirmIpKey(ip),
    PASSWORD_RESET_CONFIRM_IP_HOUR_LIMIT,
    HOUR_MS,
  );
  const tokenLimit = await checkRateLimit(
    passwordResetConfirmTokenKey(token),
    PASSWORD_RESET_CONFIRM_TOKEN_HOUR_LIMIT,
    HOUR_MS,
  );
  if (!ipLimit.ok || !tokenLimit.ok) {
    if (ipLimit.unavailable || tokenLimit.unavailable) {
      console.error(
        "[password-reset] rate limiting is unavailable; password reset not processed. Check the Upstash rate-limit configuration.",
      );
    }
    return { ok: false, kind: "invalid" };
  }

  // Same policy as registration. Checked before claiming so a weak password
  // never burns a valid token, and so the response reveals nothing about
  // whether the token itself was valid.
  if (newPassword.length > 128) {
    return { ok: false, kind: "weak_password", message: "Password must be at most 128 characters." };
  }
  const strengthError = validatePasswordStrength(newPassword);
  if (strengthError) return { ok: false, kind: "weak_password", message: strengthError };

  const passwordHash = await hashPassword(newPassword);
  const claimed = await claimAuthToken(token, "password_reset");
  if (!claimed) return { ok: false, kind: "invalid" };

  const updated = await run(
    "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL",
    [passwordHash, nowIso(), claimed.userId],
  );
  if (affectedRows(updated) !== 1) {
    // Account was deleted after the token was issued. The token is burned;
    // respond exactly like any other invalid link.
    console.error("[password-reset] reset token claimed for a missing or deleted account.");
    return { ok: false, kind: "invalid" };
  }

  // Every existing session must sign in again with the new password, and any
  // other outstanding reset links stop working. The password has already
  // changed, so failures here are logged loudly rather than reported as a
  // failed reset (a retry would only meet the burned token).
  try {
    await run("DELETE FROM sessions WHERE user_id = ?", [claimed.userId]);
  } catch {
    console.error("[password-reset] failed to revoke sessions after password reset.");
  }
  try {
    await invalidateAuthTokens(claimed.userId, "password_reset");
  } catch {
    console.error("[password-reset] failed to invalidate other reset tokens after password reset.");
  }
  try {
    await audit(claimed.userId, "account.password_reset", "user", claimed.userId, {}, ip);
  } catch {
    console.error("[password-reset] failed to write password-reset audit event.");
  }
  return { ok: true };
}
