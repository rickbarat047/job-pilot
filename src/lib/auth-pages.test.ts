import { describe, expect, it, vi } from "vitest";
import {
  FORGOT_PASSWORD_SUCCESS_MESSAGE,
  confirmEmailVerification,
  confirmPasswordReset,
  fetchEmailVerified,
  gatedActionError,
  isValidEmailFormat,
  requestPasswordReset,
  resendVerificationEmail,
  stripTokenFromAddressBar,
  validateNewPassword,
} from "./auth-pages";

function mockFetch(status: number, body: unknown) {
  return vi.fn(async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  ) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

function lastCall(fetchFn: ReturnType<typeof vi.fn>) {
  const [url, init] = fetchFn.mock.calls[fetchFn.mock.calls.length - 1] as [string, RequestInit];
  return { url, init, body: init.body ? JSON.parse(String(init.body)) : null };
}

describe("validateNewPassword (register policy)", () => {
  it("accepts a policy-compliant matching password", () => {
    expect(validateNewPassword("hunter2x", "hunter2x")).toEqual({
      passwordError: null,
      confirmError: null,
    });
  });

  it("rejects short, letter-less, number-less, and over-long passwords", () => {
    expect(validateNewPassword("a1", "a1").passwordError).toMatch(/at least 8/);
    expect(validateNewPassword("12345678", "12345678").passwordError).toMatch(/letter/);
    expect(validateNewPassword("abcdefgh", "abcdefgh").passwordError).toMatch(/number/);
    const long = `a1${"x".repeat(200)}`;
    expect(validateNewPassword(long, long).passwordError).toMatch(/128/);
  });

  it("rejects a mismatched confirmation", () => {
    expect(validateNewPassword("hunter2x", "hunter2y").confirmError).toMatch(/do not match/);
  });
});

describe("isValidEmailFormat", () => {
  it("matches the login/register client check", () => {
    expect(isValidEmailFormat("you@example.com")).toBe(true);
    expect(isValidEmailFormat("  you@example.com  ")).toBe(true);
    expect(isValidEmailFormat("not-an-email")).toBe(false);
    expect(isValidEmailFormat("")).toBe(false);
  });
});

describe("endpoint wiring", () => {
  it("forgot-password posts the trimmed email to the reset request endpoint", async () => {
    const fetchFn = mockFetch(200, { ok: true, message: FORGOT_PASSWORD_SUCCESS_MESSAGE });
    const result = await requestPasswordReset("  You@Example.com ", fetchFn);
    expect(result).toEqual({ ok: true, status: 200 });
    const { url, init, body } = lastCall(fetchFn);
    expect(url).toBe("/api/auth/password-reset/request");
    expect(init.method).toBe("POST");
    expect(body).toEqual({ email: "You@Example.com" });
  });

  it("reset confirm sends the token only to the confirm endpoint, on submit", async () => {
    const fetchFn = mockFetch(200, { ok: true });
    const result = await confirmPasswordReset("tok-abc", "hunter2x", fetchFn);
    expect(result.ok).toBe(true);
    const { url, init, body } = lastCall(fetchFn);
    expect(url).toBe("/api/auth/password-reset/confirm");
    expect(init.method).toBe("POST");
    expect(body).toEqual({ token: "tok-abc", password: "hunter2x" });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("reset confirm surfaces the generic invalid-link 400", async () => {
    const fetchFn = mockFetch(400, {
      error: "This reset link is invalid or has expired. Request a new one.",
    });
    const result = await confirmPasswordReset("bad", "hunter2x", fetchFn);
    expect(result).toEqual({
      ok: false,
      status: 400,
      error: "This reset link is invalid or has expired. Request a new one.",
    });
  });

  it("verify confirm posts the token to the verify endpoint", async () => {
    const fetchFn = mockFetch(200, { ok: true });
    const result = await confirmEmailVerification("tok-xyz", fetchFn);
    expect(result.ok).toBe(true);
    const { url, body } = lastCall(fetchFn);
    expect(url).toBe("/api/auth/verify-email");
    expect(body).toEqual({ token: "tok-xyz" });
  });

  it("verify confirm surfaces the generic invalid-link 400 with its code ignored", async () => {
    const fetchFn = mockFetch(400, {
      error: "This verification link is invalid or has expired. Sign in and request a new one.",
      code: "EMAIL_VERIFICATION_INVALID",
    });
    const result = await confirmEmailVerification("bad", fetchFn);
    expect(result.ok).toBe(false);
    expect(result.status).toBe(400);
    expect(result.error).toMatch(/invalid or has expired/);
  });

  it("resend posts to the resend endpoint with no address in the body", async () => {
    const fetchFn = mockFetch(200, { ok: true });
    const result = await resendVerificationEmail(fetchFn);
    expect(result).toEqual({ ok: true, status: 200 });
    const { url, body } = lastCall(fetchFn);
    expect(url).toBe("/api/auth/verify-email/resend");
    expect(body).toEqual({});
  });

  it("network failures resolve as not-ok instead of throwing", async () => {
    const fetchFn = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    await expect(requestPasswordReset("you@example.com", fetchFn)).resolves.toEqual({
      ok: false,
      status: 0,
    });
    const confirm = await confirmPasswordReset("tok", "hunter2x", fetchFn);
    expect(confirm.ok).toBe(false);
    expect(confirm.error).toMatch(/try again/);
  });
});

describe("fetchEmailVerified", () => {
  it("returns the signed-in user's verification status", async () => {
    await expect(
      fetchEmailVerified(mockFetch(200, { user: { emailVerified: false } })),
    ).resolves.toBe(false);
    await expect(
      fetchEmailVerified(mockFetch(200, { user: { emailVerified: true } })),
    ).resolves.toBe(true);
  });

  it("returns null when signed out", async () => {
    await expect(fetchEmailVerified(mockFetch(401, { user: null }))).resolves.toBeNull();
  });
});

describe("gatedActionError", () => {
  it("maps EMAIL_NOT_VERIFIED to banner-pointing copy", () => {
    const message = gatedActionError(
      { error: "Verify your email address to continue…", code: "EMAIL_NOT_VERIFIED" },
      "Unable to run discovery.",
    );
    expect(message).toMatch(/Verify your email address/);
    expect(message).toMatch(/resend/i);
  });

  it("keeps other server messages and falls back cleanly", () => {
    expect(gatedActionError({ error: "Boom" }, "Fallback")).toBe("Boom");
    expect(gatedActionError({}, "Fallback")).toBe("Fallback");
    expect(gatedActionError(null, "Fallback")).toBe("Fallback");
  });
});

describe("stripTokenFromAddressBar", () => {
  it("is a no-op without a window (SSR / node tests)", () => {
    expect(() => stripTokenFromAddressBar()).not.toThrow();
  });
});
