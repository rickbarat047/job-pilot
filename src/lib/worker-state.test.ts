import { describe, it, expect } from "vitest";
import {
  deriveWorkerState,
  outboxRowFromDb,
  STALE_QUEUE_MS,
  type OutboxRow,
  type WorkerStateInput,
} from "./worker-state";

const NOW = Date.parse("2026-11-28T12:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();

const noHeartbeat = null;

function row(overrides: Partial<OutboxRow> = {}): OutboxRow {
  return {
    state: "pending",
    attempts: 1,
    lastAttemptAt: null,
    nextRetryAt: null,
    errorCategory: null,
    workflowRunId: null,
    executionStatus: null,
    tasksProcessed: null,
    tasksSucceeded: null,
    tasksFailed: null,
    createdAt: iso(NOW - 60_000),
    ...overrides,
  };
}

function base(overrides: Partial<WorkerStateInput> = {}): WorkerStateInput {
  return {
    dispatchConfigured: true,
    heartbeat: noHeartbeat,
    outbox: [],
    nowMs: NOW,
    ...overrides,
  };
}

describe("deriveWorkerState — all unified states", () => {
  it("returns not_configured when the dispatch token is absent even with a live heartbeat", () => {
    const report = deriveWorkerState(
      base({
        dispatchConfigured: false,
        heartbeat: {
          status: "online",
          online: true,
          recentlySeen: true,
          processing: false,
          lastHeartbeat: iso(NOW - 1_000),
          leaseExpiresAt: iso(NOW + 60_000),
        },
      }),
    );
    expect(report.state).toBe("not_configured");
    expect(report.healthy).toBe(false);
  });

  it("returns idle and healthy when dispatch is configured with no active dispatch or heartbeat", () => {
    const report = deriveWorkerState(
      base({
        heartbeat: {
          status: "offline",
          online: false,
          recentlySeen: true,
          processing: false,
          lastHeartbeat: iso(NOW - 10 * 60_000),
          leaseExpiresAt: null,
        },
      }),
    );
    expect(report.state).toBe("idle");
    expect(report.healthy).toBe(true);
  });

  it("returns outbox_unavailable and unhealthy when the outbox read failed", () => {
    const report = deriveWorkerState(base({ outboxUnavailable: true }));
    expect(report.state).toBe("outbox_unavailable");
    expect(report.healthy).toBe(false);
  });

  it("does not report a live worker as running when the outbox is unreadable", () => {
    const report = deriveWorkerState(
      base({
        outboxUnavailable: true,
        heartbeat: {
          status: "online",
          online: true,
          recentlySeen: true,
          processing: false,
          lastHeartbeat: iso(NOW - 5_000),
          leaseExpiresAt: iso(NOW + 60_000),
        },
      }),
    );
    expect(report.state).toBe("outbox_unavailable");
    expect(report.healthy).toBe(false);
    expect(report.reason).not.toMatch(/heartbeat|idle/i);
  });

  it("returns running for a fresh online heartbeat without an active dispatch", () => {
    const report = deriveWorkerState(
      base({
        heartbeat: {
          status: "online",
          online: true,
          recentlySeen: true,
          processing: false,
          lastHeartbeat: iso(NOW - 5_000),
          leaseExpiresAt: iso(NOW + 60_000),
        },
      }),
    );
    expect(report.state).toBe("running");
    expect(report.healthy).toBe(true);
  });

  it("returns processing for a fresh heartbeat that claims active processing", () => {
    const report = deriveWorkerState(
      base({
        heartbeat: {
          status: "online",
          online: true,
          recentlySeen: true,
          processing: true,
          lastHeartbeat: iso(NOW - 5_000),
          leaseExpiresAt: iso(NOW + 60_000),
        },
      }),
    );
    expect(report.state).toBe("processing");
    expect(report.healthy).toBe(true);
  });

  it("returns dispatching when the newest outbox row is pending", () => {
    const report = deriveWorkerState(base({ outbox: [row({ state: "pending" })] }));
    expect(report.state).toBe("dispatching");
    expect(report.healthy).toBe(true);
  });

  it("returns dispatched when a dispatch was accepted but the worker has no fresh lease", () => {
    const report = deriveWorkerState(
      base({ outbox: [row({ state: "accepted", workflowRunId: "run_123" })] }),
    );
    expect(report.state).toBe("dispatched");
    expect(report.healthy).toBe(true);
  });

  it("returns dispatch_failed (unhealthy) for a recent failed dispatch attempt", () => {
    const report = deriveWorkerState(
      base({
        outbox: [
          row({
            state: "failed",
            attempts: 2,
            errorCategory: "network",
            lastAttemptAt: iso(NOW - 60_000),
            nextRetryAt: iso(NOW + 60_000),
          }),
        ],
      }),
    );
    expect(report.state).toBe("dispatch_failed");
    expect(report.healthy).toBe(false);
    expect(report.consecutiveDispatchFailures).toBe(1);
  });

  it("returns execution_failed (unhealthy) for a failed workflow execution status", () => {
    const report = deriveWorkerState(
      base({
        outbox: [
          row({
            state: "failed",
            errorCategory: "worker",
            executionStatus: "failed",
            lastAttemptAt: iso(NOW - 60_000),
            tasksFailed: 2,
          }),
        ],
      }),
    );
    expect(report.state).toBe("execution_failed");
    expect(report.healthy).toBe(false);
    expect(report.consecutiveExecutionFailures).toBe(1);
  });

  it("returns stale for an expired lease with a claimed task", () => {
    const report = deriveWorkerState(
      base({
        heartbeat: {
          status: "online",
          online: false,
          recentlySeen: true,
          processing: false,
          lastHeartbeat: iso(NOW - 45 * 60_000),
          leaseExpiresAt: iso(NOW - 15 * 60_000),
        },
        outbox: [row({ state: "leased", createdAt: iso(NOW - 10 * 60_000) })],
      }),
    );
    expect(report.state).toBe("stale");
    expect(report.healthy).toBe(false);
    expect(report.workerDiagnostics?.online).toBe(false);
  });

  it("returns stale when a queued outbox row is older than the stale threshold", () => {
    const report = deriveWorkerState(
      base({
        outbox: [row({ state: "pending", createdAt: iso(NOW - STALE_QUEUE_MS - 1) })],
      }),
    );
    expect(report.state).toBe("stale");
    expect(report.healthy).toBe(false);
    expect(report.oldestQueuedTaskAgeMs).toBeGreaterThan(STALE_QUEUE_MS);
  });

  it("does not call a recent accepted dispatch stale just because the lease expired", () => {
    const report = deriveWorkerState(
      base({
        heartbeat: {
          status: "online",
          online: false,
          recentlySeen: true,
          processing: false,
          lastHeartbeat: iso(NOW - 2 * 60_000),
          leaseExpiresAt: iso(NOW - 60_000),
        },
        outbox: [row({ state: "accepted", createdAt: iso(NOW - 60_000) })],
      }),
    );
    expect(report.state).toBe("dispatched");
  });
});

describe("deriveWorkerState — additive diagnostics", () => {
  it("exposes last dispatch/execution timestamps and oldest queued age", () => {
    const report = deriveWorkerState(
      base({
        outbox: [
          row({
            state: "accepted",
            executionStatus: "success",
            lastAttemptAt: iso(NOW - 2 * 60_000),
            createdAt: iso(NOW - 5 * 60_000),
          }),
          row({ state: "pending", createdAt: iso(NOW - 8 * 60_000) }),
        ],
      }),
    );
    expect(report.lastDispatchAt).toBe(iso(NOW - 2 * 60_000));
    expect(report.lastExecutionAt).toBe(iso(NOW - 2 * 60_000));
    expect(report.oldestQueuedTaskAgeMs).toBe(8 * 60_000);
  });

  it("falls back to updated_at for lastExecutionAt on execution rows", () => {
    const report = deriveWorkerState(
      base({
        outbox: [
          row({
            state: "accepted",
            executionStatus: "completed",
            lastAttemptAt: null,
            updatedAt: iso(NOW - 60_000),
          }),
        ],
      }),
    );
    expect(report.lastExecutionAt).toBe(iso(NOW - 60_000));
  });

  it("counts consecutive dispatch failures from the newest rows", () => {
    const report = deriveWorkerState(
      base({
        outbox: [
          row({ state: "failed", errorCategory: "http" }),
          row({ state: "failed", errorCategory: "network" }),
          row({ state: "accepted" }),
        ],
      }),
    );
    expect(report.consecutiveDispatchFailures).toBe(2);
    expect(report.consecutiveExecutionFailures).toBe(0);
  });

  it("counts consecutive execution failures from the newest rows", () => {
    const report = deriveWorkerState(
      base({
        outbox: [
          row({ state: "failed", executionStatus: "failed" }),
          row({ state: "failed", executionStatus: "error" }),
          row({ state: "failed", errorCategory: "network" }),
        ],
      }),
    );
    expect(report.consecutiveExecutionFailures).toBe(2);
    expect(report.consecutiveDispatchFailures).toBe(0);
  });

  it("returns null diagnostics and null timestamps when there is no heartbeat or outbox", () => {
    const report = deriveWorkerState(base());
    expect(report.workerDiagnostics).toBeNull();
    expect(report.lastDispatchAt).toBeNull();
    expect(report.lastExecutionAt).toBeNull();
    expect(report.oldestQueuedTaskAgeMs).toBeNull();
    expect(report.consecutiveDispatchFailures).toBe(0);
    expect(report.consecutiveExecutionFailures).toBe(0);
  });

  it("never leaks token-like strings supplied in inputs into the report", () => {
    const secret = "ghp_supersecrettoken1234567890";
    const report = deriveWorkerState(
      base({
        outbox: [
          row({
            state: "failed",
            errorCategory: secret,
            workflowRunId: secret,
            nextRetryAt: secret,
          }),
        ],
      }),
    );
    expect(JSON.stringify(report)).not.toContain(secret);
    expect(report.reason).toBeTruthy();
  });
});

describe("outboxRowFromDb", () => {
  it("normalizes snake_case DB rows and drops unrelated columns", () => {
    const normalized = outboxRowFromDb({
      state: "failed",
      attempts: 2,
      last_attempt_at: iso(NOW - 60_000),
      next_retry_at: iso(NOW + 60_000),
      error_category: "network",
      workflow_run_id: "run_123",
      execution_status: null,
      tasks_processed: 3,
      tasks_succeeded: 2,
      tasks_failed: 1,
      created_at: iso(NOW - 120_000),
      updated_at: iso(NOW - 30_000),
      secret_token: "ghp_leakme",
    });
    expect(normalized.state).toBe("failed");
    expect(normalized.attempts).toBe(2);
    expect(normalized.lastAttemptAt).toBe(iso(NOW - 60_000));
    expect(normalized.errorCategory).toBe("network");
    expect(normalized.tasksFailed).toBe(1);
    expect(normalized.updatedAt).toBe(iso(NOW - 30_000));
    expect(JSON.stringify(normalized)).not.toContain("ghp_leakme");
  });

  it("accepts Date values from Postgres and camelCase fallbacks", () => {
    const date = new Date(NOW - 30_000);
    const normalized = outboxRowFromDb({
      state: "accepted",
      stateAlias: "accepted",
      lastAttemptAt: date,
      executionStatus: "success",
      createdAt: date,
    });
    expect(normalized.lastAttemptAt).toBe(date.toISOString());
    expect(normalized.createdAt).toBe(date.toISOString());
    expect(normalized.executionStatus).toBe("success");
  });
});
