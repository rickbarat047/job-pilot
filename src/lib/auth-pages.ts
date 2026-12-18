/**
 * Client-side helpers for the Slice C auth pages (forgot / reset / verify)
 * and the signed-in verification banner.
 *
 * This module is imported by client components, so it must stay free of
 * server-only imports (no `@/lib/auth`, which pulls in node:crypto and
 * next/headers). Endpoint contracts come from Slice A/B:
 *   POST /api/auth/password-reset/request  (enumeration-safe generic 200)
 *   POST /api/auth/password-reset/confirm  (POST-only token consumption)
 *   POST /api/auth/verify-email            (POST-only token consumption)
 *   POST /api/auth/verify-email/resend     (authenticated, generic 200)
 *   GET  /api/auth/me                      (user.emailVerified)
 *
 * Tokens are only ever sent in the body of the matching confirm POST —
 * never logged, never put in analytics, never sent anywhere else.
 */

/** Keep in sync with EMAIL_NOT_VERIFIED_CODE in src/lib/auth.ts (server). */
export const EMAIL_NOT_VERIFIED_CODE = "EMAIL_NOT_VERIFIED";

/** Enumeration-safe copy: identical whether or not the account exists. */
export const FORGOT_PASSWORD_SUCCESS_MESSAGE =
  "If an account exists for that email, a reset link is on its way.";

/** Generic resend copy: the endpoint never reveals verification state. */
export const RESEND_VERIFICATION_MESSAGE =
  "If your email address still needs verification, a new verification link is on its way.";

export const RESET_LINK_INVALID_MESSAGE =
  "This reset link is invalid or has expired. Request a new one.";

export const VERIFY_LINK_INVALID_MESSAGE =
  "This verification link is invalid or has expired. Sign in and request a new one.";

/** Same format check the login/register pages use client-side. */
export function isValidEmailFormat(value: string): boolean {
  return /^\S+@\S+\.\S+$/.test(value.trim());
}

/**
 * Password policy, matching register (src/lib/password.ts
 * validatePasswordStrength + the 128-char cap in the register/reset
 * routes). The checklist labels match the register page.
 */
export const PASSWORD_RULES = [
  { label: "At least 8 characters", test: (value: string) => value.length >= 8 },
  { label: "Contains a letter", test: (value: string) => /[a-zA-Z]/.test(value) },
  { label: "Contains a number", test: (value: string) => /\d/.test(value) },
] as const;

export const PASSWORD_MAX_LENGTH = 128;

export interface NewPasswordValidation {
  passwordError: string | null;
  confirmError: string | null;
}

export function validateNewPassword(password: string, confirm: string): NewPasswordValidation {
  let passwordError: string | null = null;
  if (password.length > PASSWORD_MAX_LENGTH) {
    passwordError = `Password must be ${PASSWORD_MAX_LENGTH} characters or fewer.`;
  } else if (password.length < 8) {
    passwordError = "Password must be at least 8 characters.";
  } else if (!/[a-zA-Z]/.test(password)) {
    passwordError = "Password must include at least one letter.";
  } else if (!/\d/.test(password)) {
    passwordError = "Password must include at least one number.";
  }
  const confirmError = confirm !== password ? "Passwords do not match." : null;
  return { passwordError, confirmError };
}

type FetchFn = typeof fetch;

interface PostResult {
  ok: boolean;
  status: number;
  data: Record<string, unknown>;
}

async function postJson(fetchFn: FetchFn, url: string, body: unknown): Promise<PostResult> {
  try {
    const response = await fetchFn(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: response.ok, status: response.status, data };
  } catch {
    return { ok: false, status: 0, data: {} };
  }
}

function errorMessage(data: Record<string, unknown>, fallback: string): string {
  return typeof data.error === "string" && data.error ? data.error : fallback;
}

/**
 * Request a password-reset email. The endpoint always returns the generic
 * success shape for known/unknown/rate-limited addresses, so `ok` here only
 * distinguishes "request accepted" from a transport/origin failure — the UI
 * must show FORGOT_PASSWORD_SUCCESS_MESSAGE either way it succeeds and must
 * never imply whether the account exists.
 */
export async function requestPasswordReset(
  email: string,
  fetchFn: FetchFn = fetch,
): Promise<{ ok: boolean; status: number }> {
  const result = await postJson(fetchFn, "/api/auth/password-reset/request", { email: email.trim() });
  return { ok: result.ok, status: result.status };
}

/**
 * Consume a reset token. Only ever call this from an explicit form submit —
 * page load must never consume the token (mail scanners prefetch GETs).
 * A 400 means the link is invalid/expired/used (the client has already
 * enforced the password policy, so a weak-password 400 should not occur;
 * its message is still passed through if it does).
 */
export async function confirmPasswordReset(
  token: string,
  password: string,
  fetchFn: FetchFn = fetch,
): Promise<{ ok: boolean; status: number; error: string | null }> {
  const result = await postJson(fetchFn, "/api/auth/password-reset/confirm", { token, password });
  if (result.ok) return { ok: true, status: result.status, error: null };
  return {
    ok: false,
    status: result.status,
    error: errorMessage(result.data, "Unable to reset your password. Please try again."),
  };
}

/**
 * Consume an email-verification token. Only ever call this from an explicit
 * button click — page load must never consume the token.
 */
export async function confirmEmailVerification(
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<{ ok: boolean; status: number; error: string | null }> {
  const result = await postJson(fetchFn, "/api/auth/verify-email", { token });
  if (result.ok) return { ok: true, status: result.status, error: null };
  return {
    ok: false,
    status: result.status,
    error: errorMessage(result.data, "Unable to verify your email address. Please try again."),
  };
}

/**
 * Resend the verification email to the signed-in account's own address.
 * The endpoint returns one generic success shape for unverified,
 * already-verified, and rate-limited cases alike; `ok: false` means the
 * request itself failed (signed out, cross-site, or network).
 */
export async function resendVerificationEmail(
  fetchFn: FetchFn = fetch,
): Promise<{ ok: boolean; status: number }> {
  const result = await postJson(fetchFn, "/api/auth/verify-email/resend", {});
  return { ok: result.ok, status: result.status };
}

/**
 * Verification status of the signed-in user, or null when signed out /
 * unknown. Used by the banner (when the server layout did not already
 * supply it) and the verify page's resend/already-verified states.
 */
export async function fetchEmailVerified(fetchFn: FetchFn = fetch): Promise<boolean | null> {
  try {
    const response = await fetchFn("/api/auth/me", { cache: "no-store" });
    if (!response.ok) return null;
    const data = (await response.json().catch(() => ({}))) as {
      user?: { emailVerified?: unknown } | null;
    };
    return typeof data.user?.emailVerified === "boolean" ? data.user.emailVerified : null;
  } catch {
    return null;
  }
}

/**
 * User-facing message for a failed gated action (CV upload, discovery,
 * tailor, approve, submit). EMAIL_NOT_VERIFIED gets copy that points at
 * the verification banner's resend button; anything else keeps the
 * server's message or the caller's fallback.
 */
export function gatedActionError(data: Record<string, unknown> | null | undefined, fallback: string): string {
  if (data?.code === EMAIL_NOT_VERIFIED_CODE) {
    return "Verify your email address to continue. Check your inbox for the verification link, or resend it from the banner at the top of the page.";
  }
  return data ? errorMessage(data, fallback) : fallback;
}

/**
 * Remove the token from the address bar after the page has read it, so it
 * does not linger in browser history, screenshots, or copied URLs. The
 * token stays in component memory for the confirm POST. Trade-off: a page
 * reload after stripping loses the token and shows the request-a-new-link
 * state — acceptable for single-use links, and the pages say so.
 */
export function stripTokenFromAddressBar(): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("token")) return;
    url.searchParams.delete("token");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // Best-effort only; the Referrer-Policy: no-referrer header on these
    // routes (next.config.ts) is the other half of the defence.
  }
}
