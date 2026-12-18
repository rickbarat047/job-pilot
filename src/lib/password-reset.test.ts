import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Real SQLite in a temp file, mocked system email: no real mail is ever
// sent. Environment must be set before the db module is first imported, so
// everything under test is imported dynamically in beforeAll.
const mocks = vi.hoisted(() => ({ sendSystemEmail: vi.fn() }));
vi.mock("./transactional-email", () => ({ sendSystemEmail: mocks.sendSystemEmail }));

const tmpDir = mkdtempSync(join(tmpdir(), "jobpilot-password-reset-"));
process.env.DATABASE_PATH = join(tmpDir, "test.db");
delete process.env.DATABASE_URL;
delete process.env.POSTGRES_URL;
process.env.APP_URL = "https://app.example.test";
delete process.env.TRUST_PROXY_HEADERS;

let db: typeof import("./db");
let auth: typeof import("./auth");
let authTokens: typeof import("./auth-tokens");
let passwordReset: typeof import("./password-reset");
let rateLimit: typeof import("./rate-limit");
let passwordLib: typeof import("./password");
let requestRoute: typeof import("@/app/api/auth/password-reset/request/route");
let confirmRoute: typeof import("@/app/api/auth/password-reset/confirm/route");
let oldPasswordHash: string;
let userCounter = 0;

const GENERIC_REQUEST_BODY = {
  ok: true,
  message: "If an account exists for that email, a reset link is on its way.",
};
const GENERIC_INVALID_BODY = {
  error: "This reset link is invalid or has expired. Request a new one.",
};

beforeAll(async () => {
  db = await import("./db");
  auth = await import("./auth");
  authTokens = await import("./auth-tokens");
  passwordReset = await import("./password-reset");
  rateLimit = await import("./rate-limit");
  passwordLib = await import("./password");
  requestRoute = await import("@/app/api/auth/password-reset/request/route");
  confirmRoute = await import("@/app/api/auth/password-reset/confirm/route");
  oldPasswordHash = await passwordLib.hashPassword("OldPass123");
});

afterAll(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

beforeEach(() => {
  mocks.sendSystemEmail.mockReset();
  mocks.sendSystemEmail.mockResolvedValue({ ok: true });
  rateLimit.clearRateLimits();
  process.env.APP_URL = "https://app.example.test";
});

async function seedUser(options: { deleted?: boolean } = {}): Promise<{ id: string; email: string }> {
  userCounter += 1;
  const id = `usr_test${userCounter}`;
  const email = `user${userCounter}@example.test`;
  const now = new Date().toISOString();
  await db.run(
    "INSERT INTO users (id, email, password_hash, name, created_at, updated_at, deleted_at, email_verified_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [id, email, oldPasswordHash, "Test User", now, now, options.deleted ? now : null, now],
  );
  return { id, email };
}

function postJson(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`https://app.example.test${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://app.example.test",
      host: "app.example.test",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

async function requestReset(email: string, headers: Record<string, string> = {}) {
  const response = await requestRoute.POST(
    postJson("/api/auth/password-reset/request", { email }, headers),
  );
  const text = await response.text();
  return { status: response.status, text, body: JSON.parse(text) as unknown };
}

async function confirmReset(token: string, newPassword: string) {
  const response = await confirmRoute.POST(
    postJson("/api/auth/password-reset/confirm", { token, password: newPassword }),
  );
  const text = await response.text();
  return { status: response.status, text, body: JSON.parse(text) as unknown, headers: response.headers };
}

function emailedToken(callIndex = -1): string {
  const calls = mocks.sendSystemEmail.mock.calls;
  const call = calls.at(callIndex)?.[0] as { text?: string } | undefined;
  const match = call?.text?.match(/token=([A-Za-z0-9_-]+)/);
  if (!match) throw new Error("no reset token found in mocked email");
  return match[1];
}

describe("POST /api/auth/password-reset/request", () => {
  it("returns byte-identical responses for known, unknown, and deleted emails; mail only for the known active user", async () => {
    const known = await seedUser();
    const deleted = await seedUser({ deleted: true });

    const knownResponse = await requestReset(`  ${known.email.toUpperCase()} `);
    const unknownResponse = await requestReset("nobody@example.test");
    const deletedResponse = await requestReset(deleted.email);
    const malformedResponse = await requestReset("not-an-email");

    for (const response of [knownResponse, unknownResponse, deletedResponse, malformedResponse]) {
      expect(response.status).toBe(200);
      expect(response.body).toEqual(GENERIC_REQUEST_BODY);
      expect(response.text).toBe(knownResponse.text);
    }
    expect(mocks.sendSystemEmail).toHaveBeenCalledTimes(1);
    expect(mocks.sendSystemEmail.mock.calls[0][0].to).toBe(known.email);
  });

  it("emails a link built from APP_URL with the token once, and stores only its hash", async () => {
    const user = await seedUser();
    await requestReset(user.email);

    const mail = mocks.sendSystemEmail.mock.calls[0][0];
    const token = emailedToken();
    expect(mail.subject).toBe("Reset your JobPilot password");
    expect(mail.text).toContain(`https://app.example.test/reset-password?token=${token}`);
    expect(mail.text.split(token)).toHaveLength(2);
    expect(mail.text).toContain("ignore this email");
    expect(mail.html).toContain(`https://app.example.test/reset-password?token=${token}`);

    const row = await db.get<{ token_hash: string; purpose: string; used_at: string | null }>(
      "SELECT token_hash, purpose, used_at FROM auth_tokens WHERE user_id = ?",
      [user.id],
    );
    expect(row?.purpose).toBe("password_reset");
    expect(row?.used_at).toBeNull();
    expect(row?.token_hash).not.toBe(token);
    expect(row?.token_hash).toBe(createHash("sha256").update(token).digest("hex"));
  });

  it("per-email hourly limit stops sending after 3, response unchanged", async () => {
    const user = await seedUser();
    const responses = [];
    for (let i = 0; i < 4; i += 1) responses.push(await requestReset(user.email));
    expect(mocks.sendSystemEmail).toHaveBeenCalledTimes(3);
    for (const response of responses) {
      expect(response.status).toBe(200);
      expect(response.text).toBe(responses[0].text);
    }
  });

  it("per-email daily limit stops sending, response unchanged", async () => {
    const user = await seedUser();
    for (let i = 0; i < passwordReset.PASSWORD_RESET_EMAIL_DAY_LIMIT; i += 1) {
      await rateLimit.checkRateLimit(passwordReset.passwordResetEmailDayKey(user.email), 5, 24 * 60 * 60 * 1000);
    }
    const response = await requestReset(user.email);
    expect(response.status).toBe(200);
    expect(response.body).toEqual(GENERIC_REQUEST_BODY);
    expect(mocks.sendSystemEmail).not.toHaveBeenCalled();
  });

  it("per-IP limit stops sending, response unchanged", async () => {
    const user = await seedUser();
    for (let i = 0; i < passwordReset.PASSWORD_RESET_IP_HOUR_LIMIT; i += 1) {
      await rateLimit.checkRateLimit(passwordReset.passwordResetIpKey("local"), 20, 60 * 60 * 1000);
    }
    const response = await requestReset(user.email);
    expect(response.status).toBe(200);
    expect(response.body).toEqual(GENERIC_REQUEST_BODY);
    expect(mocks.sendSystemEmail).not.toHaveBeenCalled();
  });

  it("unconfigured system email: generic response, loud log, no token in log", async () => {
    const user = await seedUser();
    mocks.sendSystemEmail.mockResolvedValue({ ok: false, error: "RESEND_API_KEY not configured." });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await requestReset(user.email);
      expect(response.status).toBe(200);
      expect(response.body).toEqual(GENERIC_REQUEST_BODY);
      expect(errorSpy).toHaveBeenCalled();
      const logged = errorSpy.mock.calls.flat().join(" ");
      expect(logged).not.toContain(emailedToken());
      expect(logged).not.toContain(user.email);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("unset or invalid APP_URL: no mail sent, generic response, loud log", async () => {
    const user = await seedUser();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      delete process.env.APP_URL;
      const unsetResponse = await requestReset(user.email);
      expect(unsetResponse.status).toBe(200);
      expect(unsetResponse.body).toEqual(GENERIC_REQUEST_BODY);

      process.env.APP_URL = "not a url";
      const invalidResponse = await requestReset(user.email);
      expect(invalidResponse.status).toBe(200);
      expect(invalidResponse.body).toEqual(GENERIC_REQUEST_BODY);

      expect(mocks.sendSystemEmail).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalled();
      const tokens = await db.all("SELECT id FROM auth_tokens WHERE user_id = ?", [user.id]);
      expect(tokens).toHaveLength(0);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("rejects cross-site and origin-less requests without sending mail", async () => {
    const user = await seedUser();
    const crossSite = await requestReset(user.email, { origin: "https://evil.example.test" });
    expect(crossSite.status).toBe(403);

    const noOriginRequest = new Request("https://app.example.test/api/auth/password-reset/request", {
      method: "POST",
      headers: { "content-type": "application/json", host: "app.example.test" },
      body: JSON.stringify({ email: user.email }),
    });
    const noOrigin = await requestRoute.POST(noOriginRequest);
    expect(noOrigin.status).toBe(403);
    expect(mocks.sendSystemEmail).not.toHaveBeenCalled();
  });
});

describe("POST /api/auth/password-reset/confirm", () => {
  it("resets the password, revokes all sessions, invalidates other tokens, audits without the token, and does not log in", async () => {
    const user = await seedUser();
    const now = new Date().toISOString();
    const expires = new Date(Date.now() + 86_400_000).toISOString();
    for (const suffix of ["a", "b"]) {
      await db.run(
        "INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)",
        [`ses_${user.id}_${suffix}`, user.id, createHash("sha256").update(`session-${user.id}-${suffix}`).digest("hex"), expires, now],
      );
    }
    // A second outstanding reset token issued directly (request would
    // invalidate the first, so seed it after requesting).
    await requestReset(user.email);
    const token = emailedToken();
    const other = await authTokens.issueAuthToken(user.id, "password_reset");
    // issueAuthToken invalidated the emailed token; re-issue the emailed one
    // is impossible, so confirm with the directly issued token instead and
    // treat the emailed token as the "other" that must stay invalid.
    const response = await confirmReset(other.token, "NewPass123");
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toBeNull();

    expect(await auth.authenticate(user.email, "OldPass123")).toBeNull();
    expect((await auth.authenticate(user.email, "NewPass123"))?.id).toBe(user.id);

    const sessions = await db.all("SELECT id FROM sessions WHERE user_id = ?", [user.id]);
    expect(sessions).toHaveLength(0);

    const emailedAttempt = await confirmReset(token, "AnotherPass123");
    expect(emailedAttempt.status).toBe(400);
    expect(emailedAttempt.body).toEqual(GENERIC_INVALID_BODY);

    const auditRows = await db.all<{ action: string; detail: string }>(
      "SELECT action, detail FROM audit_logs WHERE user_id = ? ORDER BY created_at",
      [user.id],
    );
    expect(auditRows.map((row) => row.action)).toContain("account.password_reset_requested");
    expect(auditRows.map((row) => row.action)).toContain("account.password_reset");
    for (const row of auditRows) {
      expect(row.detail).not.toContain(token);
      expect(row.detail).not.toContain(other.token);
    }
  });

  it("invalidates other outstanding reset tokens on success", async () => {
    const user = await seedUser();
    const first = await authTokens.issueAuthToken(user.id, "password_reset");
    // Seed a second valid token without invalidating the first.
    const second = authTokens.generateAuthToken();
    const now = new Date();
    await db.run(
      "INSERT INTO auth_tokens (id, user_id, purpose, token_hash, expires_at, used_at, created_at) VALUES (?, ?, 'password_reset', ?, ?, NULL, ?)",
      [`tok_extra_${user.id}`, user.id, second.tokenHash, new Date(now.getTime() + 3_600_000).toISOString(), now.toISOString()],
    );
    expect((await confirmReset(first.token, "NewPass123")).status).toBe(200);
    const secondAttempt = await confirmReset(second.token, "OtherPass123");
    expect(secondAttempt.status).toBe(400);
    expect(secondAttempt.body).toEqual(GENERIC_INVALID_BODY);
  });

  it("unknown, expired, reused, and wrong-purpose tokens get the identical generic error", async () => {
    const user = await seedUser();

    const unknown = await confirmReset("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "NewPass123");

    const expired = await authTokens.issueAuthToken(user.id, "password_reset");
    await db.run("UPDATE auth_tokens SET expires_at = ? WHERE token_hash = ?", [
      new Date(Date.now() - 1000).toISOString(),
      authTokens.hashAuthToken(expired.token),
    ]);
    const expiredResponse = await confirmReset(expired.token, "NewPass123");

    const verify = await authTokens.issueAuthToken(user.id, "email_verify");
    const wrongPurpose = await confirmReset(verify.token, "NewPass123");
    // Wrong-purpose attempt must not burn the verification token.
    expect(await authTokens.claimAuthToken(verify.token, "email_verify")).not.toBeNull();

    await requestReset(user.email);
    const token = emailedToken();
    expect((await confirmReset(token, "NewPass123")).status).toBe(200);
    const reused = await confirmReset(token, "NewPass123");

    for (const response of [unknown, expiredResponse, wrongPurpose, reused]) {
      expect(response.status).toBe(400);
      expect(response.body).toEqual(GENERIC_INVALID_BODY);
      expect(response.text).toBe(unknown.text);
    }
  });

  it("a new request invalidates the previous link", async () => {
    const user = await seedUser();
    await requestReset(user.email);
    const firstToken = emailedToken(0);
    await requestReset(user.email);
    const secondToken = emailedToken(1);
    expect(secondToken).not.toBe(firstToken);

    const firstAttempt = await confirmReset(firstToken, "NewPass123");
    expect(firstAttempt.status).toBe(400);
    expect(firstAttempt.body).toEqual(GENERIC_INVALID_BODY);
    expect((await confirmReset(secondToken, "NewPass123")).status).toBe(200);
  });

  it("concurrent confirms with the same token succeed exactly once", async () => {
    const user = await seedUser();
    await requestReset(user.email);
    const token = emailedToken();

    const [first, second] = await Promise.all([
      confirmReset(token, "FirstPass123"),
      confirmReset(token, "SecondPass123"),
    ]);
    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([200, 400]);
    const loser = first.status === 400 ? first : second;
    expect(loser.body).toEqual(GENERIC_INVALID_BODY);

    const winnerPassword = first.status === 200 ? "FirstPass123" : "SecondPass123";
    const loserPassword = first.status === 200 ? "SecondPass123" : "FirstPass123";
    expect((await auth.authenticate(user.email, winnerPassword))?.id).toBe(user.id);
    expect(await auth.authenticate(user.email, loserPassword)).toBeNull();
  });

  it("rejects weak passwords with the register policy and does not burn the token", async () => {
    const user = await seedUser();
    await requestReset(user.email);
    const token = emailedToken();

    for (const weak of ["short1", "onlyletters", "12345678", `Aa1${"x".repeat(130)}`]) {
      const response = await confirmReset(token, weak);
      expect(response.status).toBe(400);
      expect(response.body).not.toEqual(GENERIC_INVALID_BODY);
    }
    expect((await confirmReset(token, "StrongPass123")).status).toBe(200);
  });

  it("confirm rate limiting returns the generic invalid error and does not burn the token", async () => {
    const user = await seedUser();
    await requestReset(user.email);
    const token = emailedToken();
    for (let i = 0; i < passwordReset.PASSWORD_RESET_CONFIRM_IP_HOUR_LIMIT; i += 1) {
      await rateLimit.checkRateLimit(passwordReset.passwordResetConfirmIpKey("local"), 10, 60 * 60 * 1000);
    }
    const limited = await confirmReset(token, "NewPass123");
    expect(limited.status).toBe(400);
    expect(limited.body).toEqual(GENERIC_INVALID_BODY);

    rateLimit.clearRateLimits();
    expect((await confirmReset(token, "NewPass123")).status).toBe(200);
  });

  it("exports no GET handler on either route (GET never consumes a token)", () => {
    expect((requestRoute as Record<string, unknown>).GET).toBeUndefined();
    expect((confirmRoute as Record<string, unknown>).GET).toBeUndefined();
  });
});

describe("auth token service", () => {
  it("applies the approved TTLs: reset 1 hour, verify 24 hours", async () => {
    const user = await seedUser();
    const before = Date.now();
    const reset = await authTokens.issueAuthToken(user.id, "password_reset");
    const verify = await authTokens.issueAuthToken(user.id, "email_verify");
    const resetTtl = new Date(reset.expiresAt).getTime() - before;
    const verifyTtl = new Date(verify.expiresAt).getTime() - before;
    expect(resetTtl).toBeGreaterThan(59 * 60 * 1000);
    expect(resetTtl).toBeLessThanOrEqual(60 * 60 * 1000 + 1000);
    expect(verifyTtl).toBeGreaterThan(23 * 60 * 60 * 1000);
    expect(verifyTtl).toBeLessThanOrEqual(24 * 60 * 60 * 1000 + 1000);
  });

  it("issuing cleans up expired/used rows and invalidates prior unused tokens", async () => {
    const user = await seedUser();
    const first = await authTokens.issueAuthToken(user.id, "password_reset");
    expect(await authTokens.claimAuthToken(first.token, "password_reset")).not.toBeNull();
    const second = await authTokens.issueAuthToken(user.id, "password_reset");
    // Used row from the first token was cleaned up on the second issue.
    let rows = await db.all<{ token_hash: string }>(
      "SELECT token_hash FROM auth_tokens WHERE user_id = ? AND purpose = 'password_reset'",
      [user.id],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].token_hash).toBe(authTokens.hashAuthToken(second.token));

    const third = await authTokens.issueAuthToken(user.id, "password_reset");
    expect(await authTokens.claimAuthToken(second.token, "password_reset")).toBeNull();
    expect(await authTokens.claimAuthToken(third.token, "password_reset")).not.toBeNull();
    rows = await db.all("SELECT token_hash FROM auth_tokens WHERE user_id = ?", [user.id]);
    expect(rows.length).toBeGreaterThan(0);
  });
});
