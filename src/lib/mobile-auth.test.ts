import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  let counter = 0;
  const get = vi.fn();
  const run = vi.fn();
  const all = vi.fn();
  return {
    get,
    run,
    all,
    newId: vi.fn((prefix = "id") => `${prefix}-${++counter}`),
    nowIso: vi.fn(() => "2026-01-01T00:00:00.000Z"),
    affectedRows: vi.fn((result: { changes?: number; rowCount?: number } | undefined) => result?.changes ?? result?.rowCount ?? 0),
    transaction: vi.fn(async (fn: (db: { run: typeof run; get: typeof get; all: typeof all }) => Promise<unknown>) => fn({ run, get, all })),
  };
});

vi.mock("./db", () => mocks);

import {
  authenticateMobileToken,
  constantTimeHashEqual,
  createMobileSession,
  isExpired,
  MobileAuthError,
  parseBearerToken,
  refreshMobileSession,
  revokeMobileSession,
  listMobileSessions,
  timestampMs,
} from "./mobile-auth";

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}


function allRunParams(): unknown[] {
  return mocks.run.mock.calls.flatMap((call) => (call[1] as unknown[]) ?? []);
}

const REFRESH_ROW = {
  id: "mtk-old",
  session_id: "mds-1",
  user_id: "usr-1",
  kind: "refresh",
  expires_at: "2099-01-01T00:00:00.000Z",
  revoked_at: null,
  replaced_by: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.run.mockResolvedValue({ changes: 1 });
  mocks.get.mockResolvedValue(undefined);
  mocks.all.mockResolvedValue([]);
});

describe("mobile session creation", () => {
  it("issues prefixed tokens and persists only their hashes", async () => {
    const pair = await createMobileSession("usr-1", "Pixel 9");

    expect(pair.accessToken).toMatch(/^jpa_/);
    expect(pair.refreshToken).toMatch(/^jpr_/);
    expect(pair.sessionId).toMatch(/^mds-/);

    const params = allRunParams();
    expect(params).toContain(sha256(pair.accessToken));
    expect(params).toContain(sha256(pair.refreshToken));
    expect(params).not.toContain(pair.accessToken);
    expect(params).not.toContain(pair.refreshToken);
    expect(params).toContain("Pixel 9");
    // Session + access + refresh are written inside one transaction.
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.run).toHaveBeenCalledTimes(3);
  });

  it("rolls back the session when the access token insert fails", async () => {
    const committed: string[] = [];
    mocks.transaction.mockImplementationOnce(async (fn) => {
      const pending: string[] = [];
      const tx = {
        // Only a callable run is needed here; the cast keeps the DbClient contract.
        run: (async (sql: string, params?: unknown[]) => {
          if (sql.includes("mobile_tokens") && params?.[3] === "access") {
            throw new Error("access insert failed");
          }
          pending.push(sql);
        }) as unknown as typeof mocks.run,
        get: mocks.get,
        all: mocks.all,
      };
      const result = await fn(tx);
      committed.push(...pending);
      return result;
    });

    await expect(createMobileSession("usr-1", "Pixel 9")).rejects.toThrow("access insert failed");
    expect(committed).toHaveLength(0);
  });

  it("rolls back the session and access token when the refresh token insert fails", async () => {
    const committed: string[] = [];
    mocks.transaction.mockImplementationOnce(async (fn) => {
      const pending: string[] = [];
      const tx = {
        run: (async (sql: string, params?: unknown[]) => {
          if (sql.includes("mobile_tokens") && params?.[3] === "refresh") {
            throw new Error("refresh insert failed");
          }
          pending.push(sql);
        }) as unknown as typeof mocks.run,
        get: mocks.get,
        all: mocks.all,
      };
      const result = await fn(tx);
      committed.push(...pending);
      return result;
    });

    await expect(createMobileSession("usr-1", "Pixel 9")).rejects.toThrow("refresh insert failed");
    expect(committed).toHaveLength(0);
  });

  it("bounds the device name and falls back to a generic label", async () => {
    await createMobileSession("usr-1", "   ");
    expect(allRunParams()).toContain("Android device");
  });
});

describe("bearer access tokens", () => {
  it("resolves a valid access token to its user and session", async () => {
    mocks.get.mockResolvedValue({
      id: "mtk-1",
      session_id: "mds-1",
      user_id: "usr-1",
      email: "a@example.com",
      name: "Ada",
      created_at: "2026-01-01T00:00:00.000Z",
    });

    const context = await authenticateMobileToken("jpa_valid");
    expect(context).toEqual({
      user: { id: "usr-1", email: "a@example.com", name: "Ada", createdAt: "2026-01-01T00:00:00.000Z" },
      sessionId: "mds-1",
      tokenId: "mtk-1",
    });
    const [sql, params] = mocks.get.mock.calls[0];
    expect(String(sql)).toContain("t.kind = 'access'");
    expect(String(sql)).toContain("t.expires_at > ?");
    expect(params).toEqual([sha256("jpa_valid"), "2026-01-01T00:00:00.000Z"]);
  });

  it("fails closed for unknown, expired or malformed tokens", async () => {
    expect(await authenticateMobileToken("jpa_unknown")).toBeNull();
    expect(await authenticateMobileToken("not-a-token")).toBeNull();
    expect(await authenticateMobileToken("jpr_wrong-kind")).toBeNull();
  });

  it("only accepts well-formed Bearer headers", () => {
    expect(parseBearerToken("Bearer jpa_abc")).toBe("jpa_abc");
    expect(parseBearerToken("bearer jpr_abc==")).toBe("jpr_abc==");
    expect(parseBearerToken("Basic abc")).toBeNull();
    expect(parseBearerToken(null)).toBeNull();
    expect(parseBearerToken("Bearer ")).toBeNull();
  });

  it("compares digests in constant time and rejects mismatches", () => {
    expect(constantTimeHashEqual(sha256("a"), sha256("a"))).toBe(true);
    expect(constantTimeHashEqual(sha256("a"), sha256("b"))).toBe(false);
    expect(constantTimeHashEqual("zz", "zz")).toBe(false);
  });
});

describe("refresh token rotation", () => {
  it("rotates a valid refresh token and replaces the old row", async () => {
    mocks.get
      .mockResolvedValueOnce(REFRESH_ROW)
      .mockResolvedValueOnce({ id: "mds-1" });

    const pair = await refreshMobileSession("jpr_valid");

    expect(pair.accessToken).toMatch(/^jpa_/);
    expect(pair.refreshToken).toMatch(/^jpr_/);
    expect(pair.refreshToken).not.toBe("jpr_valid");

    const conditional = mocks.run.mock.calls.find((call) => String(call[0]).includes("replaced_by = ?"));
    expect(conditional).toBeDefined();
    expect(conditional![1][2]).toBe("mtk-old");
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(allRunParams()).not.toContain("jpr_valid");
  });

  it("treats reuse of a rotated token as compromise and revokes the session", async () => {
    mocks.get.mockResolvedValueOnce({ ...REFRESH_ROW, replaced_by: "mtk-new", revoked_at: "2026-01-01T00:00:00.000Z" });

    await expect(refreshMobileSession("jpr_replayed")).rejects.toBeInstanceOf(MobileAuthError);

    const sessionRevoke = mocks.run.mock.calls.find((call) => String(call[0]).includes("UPDATE mobile_device_sessions SET revoked_at"));
    expect(sessionRevoke).toBeDefined();
    expect(sessionRevoke![1][1]).toBe("mds-1");
    const tokenRevoke = mocks.run.mock.calls.find((call) => String(call[0]).includes("UPDATE mobile_tokens SET revoked_at"));
    expect(tokenRevoke).toBeDefined();
  });

  it("revokes the session when the refresh token has expired", async () => {
    mocks.get.mockResolvedValueOnce({ ...REFRESH_ROW, expires_at: "2000-01-01T00:00:00.000Z" });
    await expect(refreshMobileSession("jpr_old")).rejects.toBeInstanceOf(MobileAuthError);
    expect(mocks.run.mock.calls.some((call) => String(call[0]).includes("UPDATE mobile_device_sessions SET revoked_at"))).toBe(true);
  });

  it("keeps the session when a concurrent rotation loses the race within the grace window", async () => {
    mocks.get
      .mockResolvedValueOnce(REFRESH_ROW)
      .mockResolvedValueOnce({ id: "mds-1" })
      .mockResolvedValueOnce({ ...REFRESH_ROW, replaced_by: "mtk-winner", revoked_at: new Date().toISOString() });
    mocks.run.mockResolvedValueOnce({ changes: 0 });

    await expect(refreshMobileSession("jpr_race")).rejects.toMatchObject({ status: 409 });
    expect(mocks.run.mock.calls.some((call) => String(call[0]).includes("UPDATE mobile_device_sessions SET revoked_at"))).toBe(false);
  });

  it("revokes the session when a concurrent rotation conflicts outside the grace window", async () => {
    mocks.get
      .mockResolvedValueOnce(REFRESH_ROW)
      .mockResolvedValueOnce({ id: "mds-1" })
      .mockResolvedValueOnce({ ...REFRESH_ROW, replaced_by: "mtk-winner", revoked_at: "2026-01-01T00:00:00.000Z" });
    mocks.run.mockResolvedValueOnce({ changes: 0 });

    await expect(refreshMobileSession("jpr_race_old")).rejects.toMatchObject({ status: 401 });
    expect(mocks.run.mock.calls.some((call) => String(call[0]).includes("UPDATE mobile_device_sessions SET revoked_at"))).toBe(true);
  });

  it("does not revoke the session when a storage failure rolls back the rotation", async () => {
    mocks.get.mockResolvedValueOnce(REFRESH_ROW).mockResolvedValueOnce({ id: "mds-1" });
    mocks.run
      .mockResolvedValueOnce({ changes: 1 })
      .mockRejectedValueOnce(new Error("insert failed"));

    await expect(refreshMobileSession("jpr_db_failure")).rejects.toThrow("insert failed");
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.run.mock.calls.some((call) => String(call[0]).includes("UPDATE mobile_device_sessions SET revoked_at"))).toBe(false);
  });

  it("treats replay within the grace window as an ambiguous retry, not theft", async () => {
    mocks.get.mockResolvedValueOnce({ ...REFRESH_ROW, replaced_by: "mtk-next", revoked_at: new Date().toISOString() });

    await expect(refreshMobileSession("jpr_retry")).rejects.toMatchObject({ status: 409 });
    expect(mocks.run.mock.calls.some((call) => String(call[0]).includes("UPDATE mobile_device_sessions SET revoked_at"))).toBe(false);
  });

  it("rejects unknown or malformed refresh tokens", async () => {
    await expect(refreshMobileSession("jpr_unknown")).rejects.toBeInstanceOf(MobileAuthError);
    await expect(refreshMobileSession("jpa_wrong-kind")).rejects.toBeInstanceOf(MobileAuthError);
    // Only the correctly-prefixed token reaches the database lookup.
    expect(mocks.get).toHaveBeenCalledTimes(1);
  });
});

describe("device session management", () => {
  it("revokes only a session owned by the caller", async () => {
    mocks.run.mockResolvedValueOnce({ changes: 0 });
    expect(await revokeMobileSession("mds-other", "usr-1")).toBe(false);
    const [sql, params] = mocks.run.mock.calls[0];
    expect(String(sql)).toContain("AND user_id = ?");
    expect(params).toEqual(["2026-01-01T00:00:00.000Z", "mds-other", "usr-1"]);
  });

  it("revokes tokens after a successful session revoke", async () => {
    expect(await revokeMobileSession("mds-1", "usr-1")).toBe(true);
    expect(mocks.run.mock.calls.some((call) => String(call[0]).includes("UPDATE mobile_tokens SET revoked_at"))).toBe(true);
  });

  it("lists active sessions and marks the current device", async () => {
    mocks.all.mockResolvedValue([
      { id: "mds-1", device_name: "Pixel", created_at: "c1", last_seen_at: "l1" },
      { id: "mds-2", device_name: "Tablet", created_at: "c2", last_seen_at: "l2" },
    ]);
    const sessions = await listMobileSessions("usr-1", "mds-2");
    expect(sessions).toEqual([
      { id: "mds-1", deviceName: "Pixel", createdAt: "c1", lastSeenAt: "l1", current: false },
      { id: "mds-2", deviceName: "Tablet", createdAt: "c2", lastSeenAt: "l2", current: true },
    ]);
  });
});

describe("timestamp normalization (PostgreSQL Date vs SQLite string)", () => {
  it("parses ISO strings and Date objects identically", () => {
    const iso = "2030-01-01T00:00:00.000Z";
    expect(timestampMs(iso)).toBe(Date.parse(iso));
    expect(timestampMs(new Date(iso))).toBe(Date.parse(iso));
  });

  it("treats unparseable or missing values as expired", () => {
    expect(timestampMs("not-a-date")).toBe(0);
    expect(timestampMs(null)).toBe(0);
    expect(isExpired("garbage")).toBe(true);
  });

  it("rejects an expired PostgreSQL Date refresh token", async () => {
    mocks.get.mockResolvedValueOnce({ ...REFRESH_ROW, expires_at: new Date("2000-01-01T00:00:00.000Z") });
    await expect(refreshMobileSession("jpr_pg_expired")).rejects.toBeInstanceOf(MobileAuthError);
    expect(mocks.run.mock.calls.some((call) => String(call[0]).includes("UPDATE mobile_device_sessions SET revoked_at"))).toBe(true);
  });

  it("accepts a future PostgreSQL Date expiry", async () => {
    mocks.get
      .mockResolvedValueOnce({ ...REFRESH_ROW, expires_at: new Date(Date.now() + 86_400_000) })
      .mockResolvedValueOnce({ id: "mds-1" });
    const pair = await refreshMobileSession("jpr_pg_future");
    expect(pair.accessToken).toMatch(/^jpa_/);
  });

  it("rejects an expired SQLite string refresh token", async () => {
    mocks.get.mockResolvedValueOnce({ ...REFRESH_ROW, expires_at: "2000-01-01T00:00:00.000Z" });
    await expect(refreshMobileSession("jpr_sqlite_expired")).rejects.toBeInstanceOf(MobileAuthError);
  });
});
