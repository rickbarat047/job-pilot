import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./tick/route";

const ORIGINAL_ENV = { ...process.env };

function makeRequest(secret?: string, url: string = "http://localhost:3000/api/cron/tick") {
  const headers: Record<string, string> = {};
  if (secret !== undefined) headers["x-cron-secret"] = secret;
  return new NextRequest(url, { headers });
}

function makeBearerRequest(token: string, url: string = "http://localhost:3000/api/cron/tick") {
  return new NextRequest(url, { headers: { authorization: `Bearer ${token}` } });
}

function makeQuerySecretRequest(secret: string, url: string = "http://localhost:3000/api/cron/tick") {
  return new NextRequest(`${url}?secret=${encodeURIComponent(secret)}`);
}

describe("cron tick authentication (header-only, timing-safe)", () => {
  beforeEach(() => {
    Object.keys(process.env).forEach((key) => {
      delete process.env[key as keyof NodeJS.ProcessEnv];
    });
    Object.assign(process.env, ORIGINAL_ENV);
    process.env.CRON_SECRET = "test-cron-secret-123";
  });

  afterEach(() => {
    Object.keys(process.env).forEach((key) => {
      delete process.env[key as keyof NodeJS.ProcessEnv];
    });
    Object.assign(process.env, ORIGINAL_ENV);
  });

  it("accepts a valid x-cron-secret header", async () => {
    process.env.CRON_SECRET = "valid-cron-secret-123";
    const res = await POST(makeRequest("valid-cron-secret-123"));
    expect(res.status).toBe(200);
  });

  it("accepts a valid Bearer token", async () => {
    process.env.CRON_SECRET = "bearer-cron-secret-456";
    const res = await POST(makeBearerRequest("bearer-cron-secret-456"));
    expect(res.status).toBe(200);
  });

  it("fails with no header when CRON_SECRET is set", async () => {
    process.env.CRON_SECRET = "some-secret";
    const res = await POST(makeRequest(undefined));
    expect(res.status).toBe(401);
  });

  it("fails with an invalid secret", async () => {
    process.env.CRON_SECRET = "correct-secret";
    const res = await POST(makeRequest("wrong-secret"));
    expect(res.status).toBe(401);
  });

  it("fails when secret is supplied only in URL query (?secret=)", async () => {
    process.env.CRON_SECRET = "query-should-not-work";
    const res = await POST(makeQuerySecretRequest("query-should-not-work"));
    expect(res.status).toBe(401);
  });

  it("fails when a valid query secret is sent without a header", async () => {
    process.env.CRON_SECRET = "header-only-secret";
    const res = await POST(makeQuerySecretRequest("header-only-secret"));
    expect(res.status).toBe(401);
  });

  it("production missing CRON_SECRET returns 503", async () => {
    process.env.CRON_SECRET = "";
    (process.env as Record<string, string>).NODE_ENV = "production";
    const res = await POST(makeRequest("anything"));
    expect(res.status).toBe(503);
  });

  it("development missing CRON_SECRET does not 503 (falls back to allowing the request)", async () => {
    (process.env as Record<string, string | undefined>).CRON_SECRET = undefined;
    const res = await POST(makeRequest(undefined));
    expect(res.status).not.toBe(503);
  });

  it("compares unequal-length tokens safely (no timing oracle)", async () => {
    process.env.CRON_SECRET = "short";
    const res = await POST(makeRequest("a-very-much-longer-secret-string-that-is-different"));
    expect(res.status).toBe(401);
  });

  it("never logs the supplied secret in any response", async () => {
    process.env.CRON_SECRET = "super-secret-token";
    const res = await POST(makeRequest("wrong-guess"));
    const body = await res.text();
    expect(body).not.toContain("wrong-guess");
    expect(body).not.toContain("super-secret-token");
    const res2 = await POST(makeRequest("super-secret-token"));
    const body2 = await res2.text();
    expect(body2).not.toContain("super-secret-token");
  });
});
