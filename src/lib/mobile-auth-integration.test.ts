import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  run: vi.fn(),
  all: vi.fn(),
  newId: vi.fn(() => "id-new"),
  nowIso: vi.fn(() => "2026-01-01T00:00:00.000Z"),
  affectedRows: vi.fn(() => 1),
  cookies: vi.fn(),
  headers: vi.fn(),
  verifyPassword: vi.fn(),
  hashPassword: vi.fn(),
  validatePasswordStrength: vi.fn(() => null),
  redirect: vi.fn(),
}));

vi.mock("./db", () => mocks);
vi.mock("./password", () => mocks);
vi.mock("next/headers", () => ({ cookies: mocks.cookies, headers: mocks.headers }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

import { requireApiUser } from "./auth";
import { middleware } from "../middleware";

function request(headers: Record<string, string>): NextRequest {
  return new NextRequest("https://app.example/api/jobs", { method: "POST", headers });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.headers.mockResolvedValue({ get: () => null });
  mocks.cookies.mockResolvedValue({ get: () => undefined, set: vi.fn(), delete: vi.fn() });
});

describe("requireApiUser bearer integration", () => {
  it("accepts a valid bearer token without touching the browser cookie", async () => {
    mocks.headers.mockResolvedValue({
      get: (name: string) => (name === "authorization" ? "Bearer jpa_valid" : null),
    });
    mocks.get.mockResolvedValue({
      id: "mtk-1",
      session_id: "mds-1",
      user_id: "usr-1",
      email: "ada@example.com",
      name: "Ada",
      created_at: "2026-01-01T00:00:00.000Z",
    });

    await expect(requireApiUser()).resolves.toEqual({
      id: "usr-1",
      email: "ada@example.com",
      name: "Ada",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    expect(mocks.cookies).not.toHaveBeenCalled();
  });

  it("fails closed on an invalid bearer token instead of falling back to a cookie", async () => {
    mocks.headers.mockResolvedValue({
      get: (name: string) => (name === "authorization" ? "Bearer jpa_invalid" : null),
    });
    mocks.get.mockResolvedValue(undefined);
    mocks.cookies.mockResolvedValue({ get: () => ({ name: "jobpilot_session", value: "cookie-token" }) });

    await expect(requireApiUser()).rejects.toMatchObject({ status: 401 });
  });

  it("keeps the existing cookie session path working", async () => {
    mocks.cookies.mockResolvedValue({
      get: () => ({ name: "jobpilot_session", value: "cookie-token" }),
    });
    mocks.get.mockResolvedValue({
      id: "usr-1",
      email: "ada@example.com",
      name: "Ada",
      created_at: "2026-01-01T00:00:00.000Z",
      expires_at: "2099-01-01T00:00:00.000Z",
    });

    await expect(requireApiUser()).resolves.toMatchObject({ id: "usr-1", email: "ada@example.com" });
  });

  it("rejects unauthenticated requests", async () => {
    await expect(requireApiUser()).rejects.toMatchObject({ status: 401 });
  });
});

describe("CSRF middleware", () => {
  const cookie = { cookie: "jobpilot_session=token" };

  it("still rejects cookie-authenticated writes without an Origin header", () => {
    expect(middleware(request({ ...cookie, host: "app.example" })).status).toBe(403);
  });

  it("still rejects cross-site cookie-authenticated writes", () => {
    const response = middleware(request({ ...cookie, host: "app.example", origin: "https://evil.example" }));
    expect(response.status).toBe(403);
  });

  it("allows same-origin cookie-authenticated writes", () => {
    const response = middleware(request({ ...cookie, host: "app.example", origin: "https://app.example" }));
    expect(response.status).toBe(200);
  });

  it("allows bearer-authenticated writes without a browser Origin header", () => {
    const response = middleware(request({ ...cookie, host: "app.example", authorization: "Bearer jpa_valid" }));
    expect(response.status).toBe(200);
  });

  it("leaves cookie-less API requests (workers, native clients) unchanged", () => {
    expect(middleware(request({ host: "app.example" })).status).toBe(200);
  });
});
