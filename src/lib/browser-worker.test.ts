import { describe, it, expect } from "vitest";
import {
  validateEnv,
  buildHeartbeatBody,
  ApiError,
  createApiError,
  isEmptyQueueResult,
  isAuthFailure,
  isCriticalHeartbeatFailure,
  shutdownExitCode,
  shouldFailWorkflowOnHttpStatus,
  shouldReportOfflineAtShutdown,
  isClaimFailure,
} from "../../scripts/browser-worker-lib.mjs";
import { DRAIN_DEFAULTS, positiveMs } from "../../scripts/browser-worker.mjs";

describe("browser worker - env validation", () => {
  it("fails clearly when APP_URL is missing", () => {
    const r = validateEnv({ WORKER_TOKEN: "t" });
    expect(r.ok).toBe(false);
    expect(r.errors.join(" ")).toMatch(/APP_URL is required/);
  });
  it("fails clearly when WORKER_TOKEN is missing", () => {
    const r = validateEnv({ APP_URL: "https://example.com" });
    expect(r.ok).toBe(false);
    expect(r.errors.join(" ")).toMatch(/WORKER_TOKEN is required/);
  });
  it("passes when both are present", () => {
    const r = validateEnv({ APP_URL: "https://example.com", WORKER_TOKEN: "t" });
    expect(r.ok).toBe(true);
    expect(r.errors).toHaveLength(0);
  });
});

describe("browser worker - heartbeat payload", () => {
  it("sends status as a top-level property for online, with no token in the body", () => {
    const body = buildHeartbeatBody("online", { worker: "playwright" }) as any;
    expect(body.status).toBe("online");
    expect(body.meta).toEqual({ worker: "playwright" });
    expect(body).not.toHaveProperty("token");
    expect(body.meta.status).toBeUndefined();
  });
  it("sends offline status as a top-level property, not nested in meta", () => {
    const body = buildHeartbeatBody("offline", { worker: "playwright", status: "online" }) as any;
    expect(body.status).toBe("offline");
    expect(body.meta.status).toBeUndefined();
  });
  it("throws on invalid status", () => {
    expect(() => buildHeartbeatBody("bogus")).toThrow(/Invalid worker status/);
  });
});

describe("browser worker - auth failures", () => {
  it("detects 401 from ApiError", () => {
    const err = createApiError(401, "POST", "/api/automation/worker", "Invalid worker token.");
    expect(isAuthFailure(err)).toBe(true);
    expect(err.status).toBe(401);
  });
  it("does not flag non-401 errors as auth failures", () => {
    const err = createApiError(500, "POST", "/x", "boom");
    expect(isAuthFailure(err)).toBe(false);
  });
  it("ApiError is an Error instance", () => {
    const err = new ApiError(404, "GET", "/x", "not found");
    expect(err instanceof Error).toBe(true);
    expect(err.status).toBe(404);
  });
});

describe("browser worker - empty queue", () => {
  it("treats missing task as empty queue (not an error)", () => {
    expect(isEmptyQueueResult({})).toBe(true);
    expect(isEmptyQueueResult({ task: null })).toBe(true);
    expect(isEmptyQueueResult(undefined)).toBe(true);
  });
  it("treats a present task as work", () => {
    expect(isEmptyQueueResult({ task: { id: "t1" } })).toBe(false);
  });
});

describe("browser worker - http status handling", () => {
  it("flags 401, 404, and 5xx as workflow-failing", () => {
    expect(shouldFailWorkflowOnHttpStatus(401)).toBe(true);
    expect(shouldFailWorkflowOnHttpStatus(404)).toBe(true);
    expect(shouldFailWorkflowOnHttpStatus(500)).toBe(true);
    expect(shouldFailWorkflowOnHttpStatus(503)).toBe(true);
  });
  it("does not flag 2xx/400 as workflow-failing", () => {
    expect(shouldFailWorkflowOnHttpStatus(200)).toBe(false);
    expect(shouldFailWorkflowOnHttpStatus(400)).toBe(false);
  });
});

describe("browser worker - one-shot availability", () => {
  it("keeps a scheduled one-shot worker online between runs", () => {
    expect(shouldReportOfflineAtShutdown(true)).toBe(false);
  });
  it("marks a long-running worker offline when it shuts down", () => {
    expect(shouldReportOfflineAtShutdown(false)).toBe(true);
  });
});

describe("browser worker - claim failures", () => {
  it("treats any claim error as a workflow failure", () => {
    expect(isClaimFailure(createApiError(422, "POST", "/api/automation/worker/tasks/claim", "bad payload"))).toBe(true);
    expect(isClaimFailure(createApiError(500, "POST", "/api/automation/worker/tasks/claim", "boom"))).toBe(true);
    expect(isClaimFailure(new Error("network down"))).toBe(true);
  });
  it("does not treat an empty result as a claim failure", () => {
    expect(isClaimFailure(null)).toBe(false);
    expect(isClaimFailure(undefined)).toBe(false);
  });
});

describe("browser worker - bounded drain configuration", () => {
  it("defaults DRAIN_IDLE_MS to 35s and MAX_RUNTIME_MS to 8 minutes", () => {
    expect(DRAIN_DEFAULTS.drainIdleMs).toBe(35_000);
    expect(DRAIN_DEFAULTS.maxRuntimeMs).toBe(8 * 60 * 1000);
  });
  it("falls back to defaults for missing, zero, negative or non-numeric values", () => {
    expect(positiveMs(undefined, 35_000)).toBe(35_000);
    expect(positiveMs("0", 35_000)).toBe(35_000);
    expect(positiveMs("-1", 35_000)).toBe(35_000);
    expect(positiveMs("abc", 35_000)).toBe(35_000);
    expect(positiveMs("1500", 35_000)).toBe(1_500);
  });
});

describe("browser worker - shutdown exit code", () => {
  it("returns 1 when processing failed, even if offline heartbeat succeeded", () => {
    expect(shutdownExitCode(true, false)).toBe(1);
  });
  it("returns 1 when offline heartbeat failed", () => {
    expect(shutdownExitCode(false, true)).toBe(1);
  });
  it("returns 0 when both succeeded", () => {
    expect(shutdownExitCode(false, false)).toBe(0);
  });
  it("returns 1 when both failed", () => {
    expect(shutdownExitCode(true, true)).toBe(1);
  });
});

describe("browser worker - critical heartbeat failure", () => {
  it("flags 401/404/5xx as critical", () => {
    expect(isCriticalHeartbeatFailure(createApiError(401, "POST", "/x", "unauth"))).toBe(true);
    expect(isCriticalHeartbeatFailure(createApiError(404, "POST", "/x", "not found"))).toBe(true);
    expect(isCriticalHeartbeatFailure(createApiError(500, "POST", "/x", "boom"))).toBe(true);
    expect(isCriticalHeartbeatFailure(createApiError(503, "POST", "/x", "boom"))).toBe(true);
  });
  it("does not flag 2xx/400/transient errors as critical", () => {
    expect(isCriticalHeartbeatFailure(createApiError(200, "POST", "/x", "ok"))).toBe(false);
    expect(isCriticalHeartbeatFailure(createApiError(400, "POST", "/x", "bad"))).toBe(false);
    expect(isCriticalHeartbeatFailure(new Error("network down"))).toBe(false);
  });
  it("detects critical status from message when no status property", () => {
    expect(isCriticalHeartbeatFailure(new Error("POST /x -> 404: not found"))).toBe(true);
    expect(isCriticalHeartbeatFailure(new Error("POST /x -> 500: boom"))).toBe(true);
    expect(isCriticalHeartbeatFailure(new Error("POST /x -> 401: unauth"))).toBe(true);
  });
});

describe("browser worker - critical heartbeat in exit code", () => {
  it("returns 1 when startup heartbeat failed critically, even if processing succeeded", () => {
    expect(shutdownExitCode(false, false, true)).toBe(1);
  });
  it("returns 1 when periodic critical failure recorded, even if shutdown heartbeat ok", () => {
    expect(shutdownExitCode(false, false, true)).toBe(1);
  });
  it("shutdown failure does not conceal an earlier critical heartbeat failure", () => {
    expect(shutdownExitCode(false, true, true)).toBe(1);
  });
  it("returns 0 only when no failure of any kind", () => {
    expect(shutdownExitCode(false, false, false)).toBe(0);
  });
});
