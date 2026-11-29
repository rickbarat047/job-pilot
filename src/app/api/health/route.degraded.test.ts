import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mocks = vi.hoisted(() => ({
  dbGet: vi.fn(),
  dbAll: vi.fn(),
  workerStatusSnapshot: vi.fn(),
  isWorkerDispatchConfigured: vi.fn(),
  isAIEnabled: vi.fn(),
  resolveStorageProvider: vi.fn(),
  loggerInfo: vi.fn(),
  loggerWarn: vi.fn(),
  loggerError: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ get: mocks.dbGet, all: mocks.dbAll }));
vi.mock("@/lib/automation", () => ({
  workerStatusSnapshot: mocks.workerStatusSnapshot,
  updateWorkerHeartbeat: vi.fn(),
}));
vi.mock("@/lib/worker-dispatch", () => ({ isWorkerDispatchConfigured: mocks.isWorkerDispatchConfigured }));
vi.mock("@/lib/ai/provider", () => ({ isAIEnabled: mocks.isAIEnabled }));
vi.mock("@/lib/storage", () => ({ resolveStorageProvider: mocks.resolveStorageProvider }));
vi.mock("@/lib/worker-auth", () => ({ verifyWorkerToken: vi.fn() }));
vi.mock("@/lib/logger", () => ({
  logger: { info: mocks.loggerInfo, warn: mocks.loggerWarn, error: mocks.loggerError },
}));

import { GET, overallStatus, type HealthComponents } from "./route";
import { GET as workerGET } from "../automation/worker/route";

const healthy: HealthComponents = {
  frontend: "ok",
  database: "ok",
  authentication: "ok",
  storage: "ok",
  ai: "configured",
  worker: "online",
  workerDispatchConfigured: true,
  workerDiagnostics: { online: true, lastHeartbeat: "2026-11-27T00:00:00.000Z", processing: false },
  workerState: "running",
  workerStateHealthy: true,
  workerStateReason: "The worker heartbeat is fresh and active.",
  lastDispatchAt: null,
  lastExecutionAt: null,
  oldestQueuedTaskAgeMs: null,
  consecutiveDispatchFailures: 0,
  consecutiveExecutionFailures: 0,
  email: "configured",
};

describe("overallStatus", () => {
  it("is ok when every component is healthy", () => {
    expect(overallStatus(healthy)).toBe("ok");
  });

  it("is error when the database is unavailable", () => {
    expect(overallStatus({ ...healthy, database: "unavailable" })).toBe("error");
  });

  it("is degraded when the browser worker is offline", () => {
    expect(overallStatus({ ...healthy, worker: "offline" })).toBe("degraded");
  });

  it("is degraded when the outbox is unavailable even if the worker heartbeat is online", () => {
    expect(
      overallStatus({
        ...healthy,
        workerState: "outbox_unavailable",
        workerStateHealthy: false,
      }),
    ).toBe("degraded");
  });

  it("is degraded when AI is in deterministic fallback", () => {
    expect(overallStatus({ ...healthy, ai: "fallback" })).toBe("degraded");
  });

  it("is degraded when storage, authentication or email is unavailable", () => {
    expect(overallStatus({ ...healthy, storage: "unavailable" })).toBe("degraded");
    expect(overallStatus({ ...healthy, authentication: "unavailable" })).toBe("degraded");
    expect(overallStatus({ ...healthy, email: "unconfigured" })).toBe("degraded");
  });
});

describe("GET /api/health component status", () => {
  const saved = {
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_USER: process.env.SMTP_USER,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.dbGet.mockResolvedValue({ ok: 1 });
    mocks.dbAll.mockResolvedValue([]);
    mocks.workerStatusSnapshot.mockResolvedValue({
      status: "online",
      lastHeartbeat: "2026-11-27T00:00:00.000Z",
      meta: {},
      online: true,
      recentlySeen: true,
      processing: false,
      leaseExpiresAt: null,
    });
    mocks.isWorkerDispatchConfigured.mockReturnValue(true);
    mocks.isAIEnabled.mockReturnValue(true);
    mocks.resolveStorageProvider.mockReturnValue("supabase");
    process.env.RESEND_API_KEY = "test-key";
  });

  afterEach(() => {
    for (const key of ["RESEND_API_KEY", "SMTP_HOST", "SMTP_USER"] as const) {
      const value = saved[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("reports ok with 200 when all probes pass", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.status).toBe("ok");
    expect(body.database).toBe("ok");
    expect(body.authentication).toBe("ok");
    expect(body.storage).toBe("ok");
    expect(body.worker).toBe("online");
    expect(body.ai).toBe("configured");
    expect(body.timestamp).toBeTruthy();
  });

  it("reports ok with 200 when dispatch is configured even if the cloud worker is idle", async () => {
    mocks.workerStatusSnapshot.mockResolvedValue({
      status: "offline",
      lastHeartbeat: "2026-11-20T00:00:00.000Z",
      meta: {},
      online: false,
      recentlySeen: true,
      processing: false,
      leaseExpiresAt: null,
    });
    const response = await GET();
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.worker).toBe("online");
    expect(body.workerState).toBe("idle");
    expect(body.workerStateHealthy).toBe(true);
    expect(body.workerDiagnostics.online).toBe(false);
  });

  it("reports degraded with 200 when dispatch is not configured but the database is ok", async () => {
    mocks.isWorkerDispatchConfigured.mockReturnValue(false);
    const response = await GET();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.status).toBe("degraded");
    expect(body.worker).toBe("offline");
    expect(body.database).toBe("ok");
  });

  it("reports degraded when AI is in fallback mode", async () => {
    mocks.isAIEnabled.mockReturnValue(false);
    const body = await (await GET()).json();
    expect(body.status).toBe("degraded");
    expect(body.ai).toBe("fallback");
  });

  it("reports degraded when storage is unconfigured", async () => {
    mocks.resolveStorageProvider.mockImplementation(() => {
      throw new Error("storage not configured");
    });
    const body = await (await GET()).json();
    expect(body.status).toBe("degraded");
    expect(body.storage).toBe("unavailable");
  });

  it("reports error with 503 when the database probe fails", async () => {
    mocks.dbGet.mockRejectedValue(new Error("db down"));
    const response = await GET();
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.status).toBe("error");
    expect(body.database).toBe("unavailable");
    expect(mocks.loggerError).toHaveBeenCalled();
  });

  it("reports degraded with 200 and never 503 when the outbox read fails", async () => {
    mocks.dbAll.mockRejectedValue(new Error('relation "worker_dispatch_outbox" does not exist'));
    const response = await GET();
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.status).toBe("degraded");
    expect(body.database).toBe("ok");
    expect(body.workerState).toBe("outbox_unavailable");
    expect(body.workerStateHealthy).toBe(false);
    expect(body.worker).toBe("unavailable");
  });

  it("does not expose SQL text, connection strings or raw errors when the outbox read fails", async () => {
    const sql = 'SELECT state FROM worker_dispatch_outbox WHERE state = \'failed\'';
    const connection = "postgresql://app:supersecret@db.internal:5432/jobpilot";
    mocks.dbAll.mockRejectedValue(new Error(`${sql} failed with ${connection}`));
    const body = await (await GET()).json();
    const text = JSON.stringify(body);
    expect(body.workerState).toBe("outbox_unavailable");
    expect(text).not.toContain(sql);
    expect(text).not.toContain("supersecret");
    expect(text).not.toContain("postgresql://");
  });

  it("logs only a generic category for an outbox read failure", async () => {
    mocks.dbAll.mockRejectedValue(new Error('relation "worker_dispatch_outbox" does not exist'));
    await GET();
    expect(mocks.loggerWarn).toHaveBeenCalledWith(
      "Worker outbox read failed",
      expect.objectContaining({ category: "outbox_unavailable" }),
    );
    for (const call of mocks.loggerWarn.mock.calls) {
      expect(JSON.stringify(call)).not.toContain("worker_dispatch_outbox");
    }
  });

  it("keeps the worker GET route in agreement with health when the outbox is unreadable", async () => {
    mocks.dbAll.mockRejectedValue(new Error("outbox read failed"));
    const healthBody = await (await GET()).json();
    const workerBody = await (await workerGET()).json();
    expect(workerBody.workerState).toBe("outbox_unavailable");
    expect(workerBody.workerState).toBe(healthBody.workerState);
    expect(workerBody.workerStateHealthy).toBe(healthBody.workerStateHealthy);
    expect(workerBody.workerStateReason).toBe(healthBody.workerStateReason);
  });

  it("reports degraded with 200 when a recent dispatch failed", async () => {
    mocks.dbAll.mockResolvedValue([
      {
        state: "failed",
        attempts: 2,
        error_category: "network",
        last_attempt_at: new Date(Date.now() - 60_000).toISOString(),
        created_at: new Date(Date.now() - 120_000).toISOString(),
      },
    ]);
    const response = await GET();
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.status).toBe("degraded");
    expect(body.workerState).toBe("dispatch_failed");
    expect(body.workerStateHealthy).toBe(false);
    expect(body.worker).toBe("offline");
    expect(body.consecutiveDispatchFailures).toBe(1);
  });

  it("reports degraded with 200 when the worker execution failed", async () => {
    mocks.dbAll.mockResolvedValue([
      {
        state: "failed",
        error_category: "worker",
        execution_status: "failed",
        last_attempt_at: new Date(Date.now() - 60_000).toISOString(),
        created_at: new Date(Date.now() - 120_000).toISOString(),
      },
    ]);
    const response = await GET();
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.status).toBe("degraded");
    expect(body.workerState).toBe("execution_failed");
    expect(body.consecutiveExecutionFailures).toBe(1);
  });

  it("reports degraded with 200 when a queued dispatch is stale", async () => {
    mocks.dbAll.mockResolvedValue([
      { state: "pending", created_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString() },
    ]);
    const response = await GET();
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.status).toBe("degraded");
    expect(body.workerState).toBe("stale");
    expect(body.workerStateHealthy).toBe(false);
  });

  it("does not expose token-like outbox values in the health response", async () => {
    const secret = "ghp_healthleak888888";
    mocks.dbAll.mockResolvedValue([
      { state: "failed", error_category: secret, workflow_run_id: secret },
    ]);
    const text = JSON.stringify(await (await GET()).json());
    expect(text).not.toContain(secret);
  });

  it("logs the real status instead of an unconditional ok:true", async () => {
    mocks.isWorkerDispatchConfigured.mockReturnValue(false);
    await GET();
    expect(mocks.loggerInfo).toHaveBeenCalledWith(
      "Health check completed",
      expect.objectContaining({ status: "degraded", database: "ok", worker: "offline" }),
    );
    expect(mocks.loggerInfo).not.toHaveBeenCalledWith(
      "Health check completed",
      expect.objectContaining({ ok: true }),
    );
  });
});
