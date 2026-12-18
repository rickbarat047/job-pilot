import { createHash } from "node:crypto";
import { audit, normalizeEmail, type SessionUser } from "./auth";
import { claimAuthToken, hashAuthToken, invalidateAuthTokens, issueAuthToken } from "./auth-tokens";
import { affectedRows, get, nowIso, run } from "./db";
import { validatedAppBaseUrl } from "./password-reset";
import { checkRateLimit } from "./rate-limit";
import { sendSystemEmail } from "./transactional-email";

/**
 * Email verification flow (Slice B, backend only; the /verify-email page is
 * Slice C, so emailed links land on a page that does not exist yet).
 *
 * New registrations start unverified (users.email_verified_at IS NULL) and
 * are emailed a single-use 24-hour token. Sign-in stays allowed while
 * unverified; CV upload, discovery, tailor, approve, and submit are gated
 * server-side via requireVerifiedUser. Existing users were grandfathered
 * as verified by migration 0006 / the bootstrap backfill.
 *
 * Mail goes only through sendSystemEmail (Resend). User-connected SMTP and
 * demo mode are never used here, and an unconfigured Resend or invalid
 * APP_URL means no mail is sent and a loud server-side error is logged --
 * never a fake success, and never with the token or account email in the
 * log. Registration must not fail because verification mail could not be
 * sent, so the send helpers below never throw.
 */

// Per-user and per-email limits are the reliable controls until audit
// blocker B3 (client IP identity) is fixed: clientIp() returns "local" for
// everyone unless TRUST_PROXY_HEADERS is set behind a trusted proxy, which
// makes the per-IP bucket global. The confirm per-IP cap is defence in
// depth once B3 lands; tokens are 256-bit and single-use regardless.
export const EMAIL_VERIFY_RESEND_USER_HOUR_LIMIT = 3;
export const EMAIL_VERIFY_RESEND_EMAIL_HOUR_LIMIT = 3;
export const EMAIL_VERIFY_CONFIRM_IP_HOUR_LIMIT = 10;
export const EMAIL_VERIFY_CONFIRM_TOKEN_HOUR_LIMIT = 10;

const HOUR_MS = 60 * 60 * 1000;

function emailBucketId(normalizedEmail: string): string {
  // Hash the email so rate-limit stores (Redis / in-memory) never hold
  // account email addresses.
  return createHash("sha256").update(normalizedEmail).digest("hex");
}

export function emailVerifyResendUserKey(userId: string): string {
  return `email-verify-resend:user:${userId}`;
}

export function emailVerifyResendEmailKey(normalizedEmail: string): string {
  return `email-verify-resend:email:${emailBucketId(normalizedEmail)}`;
}

export function emailVerifyConfirmIpKey(ip: string): string {
  return `email-verify-confirm:ip:${ip}`;
}

export function emailVerifyConfirmTokenKey(token: string): string {
  return `email-verify-confirm:token:${hashAuthToken(token).slice(0, 16)}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export interface VerificationEmailOutcome {
  /** Internal only -- route responses are identical either way. */
  sent: boolean;
}

/**
 * Issue a fresh verification token (invalidating previous ones) and email
 * the link to the account address. Never throws: callers (registration,
 * resend) must succeed with their generic response even when mail is
 * unconfigured or fails, while operators get a loud log with no token and
 * no email address in it.
 */
export async function sendVerificationEmail(
  user: { id: string; email: string },
  ip?: string,
): Promise<VerificationEmailOutcome> {
  try {
    const baseUrl = validatedAppBaseUrl();
    if (!baseUrl) {
      console.error(
        "[email-verification] APP_URL is unset or invalid; verification email not sent. Set APP_URL to the public https origin.",
      );
      return { sent: false };
    }
    const { token } = await issueAuthToken(user.id, "email_verify");
    const link = `${baseUrl}/verify-email?token=${encodeURIComponent(token)}`;
    const result = await sendSystemEmail({
      to: user.email,
      subject: "Verify your JobPilot email address",
      text: [
        "Welcome to JobPilot. Please verify this email address to unlock CV upload, job discovery, and applications.",
        "",
        `Verify your email address: ${link}`,
        "",
        "This link expires in 24 hours and can be used once.",
        "If you did not create a JobPilot account, you can ignore this email.",
      ].join("\n"),
      html: [
        "<p>Welcome to JobPilot. Please verify this email address to unlock CV upload, job discovery, and applications.</p>",
        `<p><a href="${escapeHtml(link)}">Verify your email address</a></p>`,
        "<p>This link expires in 24 hours and can be used once.</p>",
        "<p>If you did not create a JobPilot account, you can ignore this email.</p>",
      ].join("\n"),
    });
    if (!result.ok) {
      console.error(
        "[email-verification] system email send failed; verification email not delivered. Check RESEND_API_KEY and EMAIL_FROM configuration.",
      );
    }
    try {
      await audit(user.id, "account.email_verification_requested", "user", user.id, { sent: result.ok }, ip);
    } catch {
      console.error("[email-verification] failed to write verification request audit event.");
    }
    return { sent: result.ok };
  } catch {
    console.error("[email-verification] unexpected failure sending verification email.");
    return { sent: false };
  }
}

/**
 * Registration-time send. Counts against the same per-user/per-email
 * resend budget (best-effort: the result is ignored so a rate-limit outage
 * never blocks the first verification email or the registration itself),
 * so register + resend together stay within the hourly cap.
 */
export async function sendInitialVerificationEmail(
  user: { id: string; email: string },
  ip?: string,
): Promise<VerificationEmailOutcome> {
  try {
    await checkRateLimit(emailVerifyResendUserKey(user.id), EMAIL_VERIFY_RESEND_USER_HOUR_LIMIT, HOUR_MS);
    await checkRateLimit(
      emailVerifyResendEmailKey(normalizeEmail(user.email)),
      EMAIL_VERIFY_RESEND_EMAIL_HOUR_LIMIT,
      HOUR_MS,
    );
  } catch {
    // Best-effort budget accounting only; never block registration.
  }
  return sendVerificationEmail(user, ip);
}

/**
 * Resend for the signed-in user. The address always comes from the account
 * row for the session user -- never from request input -- so this cannot
 * mail anyone else. Already-verified, rate-limited, and
 * rate-limit-unavailable cases all return sent:false and the route answers
 * with one generic success shape, so nothing about account state leaks.
 */
export async function resendVerificationEmail(
  sessionUser: SessionUser,
  ip?: string,
): Promise<VerificationEmailOutcome> {
  const account = await get<{ email: string; email_verified_at: string | null; deleted_at: string | null }>(
    "SELECT email, email_verified_at, deleted_at FROM users WHERE id = ?",
    [sessionUser.id],
  );
  if (!account || account.deleted_at || account.email_verified_at) {
    return { sent: false };
  }
  const email = normalizeEmail(account.email);
  const userLimit = await checkRateLimit(
    emailVerifyResendUserKey(sessionUser.id),
    EMAIL_VERIFY_RESEND_USER_HOUR_LIMIT,
    HOUR_MS,
  );
  const emailLimit = userLimit.ok
    ? await checkRateLimit(emailVerifyResendEmailKey(email), EMAIL_VERIFY_RESEND_EMAIL_HOUR_LIMIT, HOUR_MS)
    : userLimit;
  if (!userLimit.ok || !emailLimit.ok) {
    if (userLimit.unavailable || emailLimit.unavailable) {
      console.error(
        "[email-verification] rate limiting is unavailable; verification email not resent. Check the Upstash rate-limit configuration.",
      );
    }
    return { sent: false };
  }
  return sendVerificationEmail({ id: sessionUser.id, email: account.email }, ip);
}

export type EmailVerificationConfirmOutcome = { ok: true } | { ok: false; kind: "invalid" };

/**
 * Consume a verification token (POST only at the route, so mail-scanner
 * GETs cannot burn it). The claim is the atomic conditional UPDATE in
 * auth-tokens: unknown, expired, used, wrong-purpose, and rate-limited
 * tokens are indistinguishable. Confirming an already-verified account
 * with a still-valid token succeeds idempotently and preserves the
 * original verified timestamp. No session is created here.
 */
export async function confirmEmailVerification(
  token: string,
  ip: string,
): Promise<EmailVerificationConfirmOutcome> {
  const ipLimit = await checkRateLimit(emailVerifyConfirmIpKey(ip), EMAIL_VERIFY_CONFIRM_IP_HOUR_LIMIT, HOUR_MS);
  const tokenLimit = await checkRateLimit(
    emailVerifyConfirmTokenKey(token),
    EMAIL_VERIFY_CONFIRM_TOKEN_HOUR_LIMIT,
    HOUR_MS,
  );
  if (!ipLimit.ok || !tokenLimit.ok) {
    if (ipLimit.unavailable || tokenLimit.unavailable) {
      console.error(
        "[email-verification] rate limiting is unavailable; verification not processed. Check the Upstash rate-limit configuration.",
      );
    }
    return { ok: false, kind: "invalid" };
  }

  const claimed = await claimAuthToken(token, "email_verify");
  if (!claimed) return { ok: false, kind: "invalid" };

  const account = await get<{ email_verified_at: string | null; deleted_at: string | null }>(
    "SELECT email_verified_at, deleted_at FROM users WHERE id = ?",
    [claimed.userId],
  );
  if (!account || account.deleted_at) {
    // Account was deleted after the token was issued. The token is burned;
    // respond exactly like any other invalid link.
    console.error("[email-verification] verification token claimed for a missing or deleted account.");
    return { ok: false, kind: "invalid" };
  }
  const alreadyVerified = Boolean(account.email_verified_at);

  const now = nowIso();
  const updated = await run(
    "UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ? AND deleted_at IS NULL",
    [now, now, claimed.userId],
  );
  if (affectedRows(updated) !== 1) {
    console.error("[email-verification] failed to mark account email as verified.");
    return { ok: false, kind: "invalid" };
  }

  // The account is verified now; other outstanding links stop working.
  // Failures here are logged loudly rather than reported as a failed
  // verification (a retry would only meet the burned token).
  try {
    await invalidateAuthTokens(claimed.userId, "email_verify");
  } catch {
    console.error("[email-verification] failed to invalidate other verification tokens.");
  }
  try {
    await audit(claimed.userId, "account.email_verified", "user", claimed.userId, { alreadyVerified }, ip);
  } catch {
    console.error("[email-verification] failed to write email-verified audit event.");
  }
  return { ok: true };
}
