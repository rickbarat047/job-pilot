import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

/**
 * JP-026 outbox unit tests. Everything is mocked: no database, no network and
 * no credentials. The tests assert the durable state machine (claim -> dispatch
 * -> record) and that no raw error text or token is ever persisted.
 */
const TOKEN = "ghp_JP026_outbox_doNotLeak_4b8e";
const NOW = "2026-11-28T10:00:00.000Z";
const TASK_ID = "tsk_1";
const OUTBOX_ID = "obx_1";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  run: vi.fn(),
  get: vi.fn(),
  all: vi.fn(),
  newId: vi.fn(),
  nowIso: vi.fn(),
  dispatch: vi.fn(),
  warn: vi.fn(),
  order: [] as string[],
}));

vi.mock("./db", () => ({
  transaction: mocks.transaction,
  run: mocks.run,
  get: mocks.get,
  all: mocks.all,
  newId: mocks.newId,
  nowIso: mocks.nowIso,
  parseJson: (value: unknown, fallback: unknown) => {
    if (typeof value === "string") {
      try { return JSON.parse(value); } catch { return fallback; }
    }
    return value ?? fallback;
  },
}));
vi.mock("./worker-dispatch", () => ({ dispatchBrowserWorker: mocks.dispatch }));
vi.mock("./logger", () => ({
  logger: { warn: mocks.warn, info: vi.fn(), error: vi.fn() },
}));

import {
  dispatchBrowserApplyOutbox,
  enqueueBrowserApplyWithOutbox,
  recoverWorkerDispatchOutbox,
} from "./worker-dispatch-outbox";

function pendingRow(overrides: Record<string, unknown> = {}) {
  return {
    id: OUTBOX_ID,
    task_id: TASK_ID,
    state: "pending",
    attempts: 0,
    next_retry_at: NOW,
    last_attempt_at: null,
    error_category: null,
    created_at: NOW,
    updated_at: NOW,
    workflow_run_id: null,
    execution_status: null,
    tasks_processed: null,
    tasks_succeeded: null,
    tasks_failed: null,
    ...overrides,
  };
}

function sqlCalls(): Array<{ sql: string; params: unknown[] }> {
  return mocks.run.mock.calls.map(([sql, params]) => ({ sql: String(sql), params: (params ?? []) as unknown[] }));
}

function findSql(fragment: string) {
  return sqlCalls().find((call) => call.sql.includes(fragment));
}

function lastSql(fragment: string) {
  return sqlCalls().filter((call) => call.sql.includes(fragment)).at(-1);
}

function allSqlText(): string {
  return sqlCalls().map((call) => call.sql).join("\n");
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.order.length = 0;
  const idCounters: Record<string, number> = {};
  mocks.newId.mockImplementation((prefix: string) => {
    idCounters[prefix] = (idCounters[prefix] ?? 0) + 1;
    return `${prefix}_${idCounters[prefix]}`;
  });
  mocks.nowIso.mockReturnValue(NOW);
  mocks.run.mockResolvedValue({ changes: 1 });
  mocks.get.mockResolvedValue(pendingRow());
  mocks.all.mockResolvedValue([]);
  mocks.warn.mockImplementation(() => {});
  mocks.dispatch.mockImplementation(async () => {
    mocks.order.push("dispatch");
    return { ok: true, status: 204 };
  });
  mocks.transaction.mockImplementation(async (fn: (client: unknown) => Promise<unknown>) => {
    mocks.order.push("tx-start");
    const result = await fn({ run: mocks.run, get: mocks.get, all: mocks.all });
    mocks.order.push("tx-end");
    return result;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("enqueueBrowserApplyWithOutbox", () => {
  it("inserts the queued browser task and its outbox row in one transaction before dispatch", async () => {
    const result = await enqueueBrowserApplyWithOutbox("user-1", {
      applicationId: "app-1", jobId: "job-1", submit: true,
    }, 2);

    expect(result).toEqual({ taskId: "tsk_1", outboxId: "obx_1" });
    expect(mocks.transaction).toHaveBeenCalledTimes(1);

    const taskInsert = findSql("INSERT INTO automation_tasks");
    const outboxInsert = findSql("INSERT INTO worker_dispatch_outbox");
    expect(taskInsert).toBeDefined();
    expect(outboxInsert).toBeDefined();
    expect(taskInsert?.sql).toContain("'queued'");
    expect(taskInsert?.params).toContain("browser-apply");
    expect(outboxInsert?.params).toContain(TASK_ID);
    expect(outboxInsert?.params).toContain("pending");

    // No PII/payload columns in the outbox row.
    expect(outboxInsert?.sql).not.toContain("payload");
    expect(JSON.stringify(outboxInsert?.params)).not.toContain("app-1");
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it("keeps the application payload in the task row only", async () => {
    await enqueueBrowserApplyWithOutbox("user-2", { applicationId: "secret-app-id" });
    const taskInsert = findSql("INSERT INTO automation_tasks");
    expect(JSON.stringify(taskInsert?.params)).toContain("secret-app-id");
    expect(JSON.stringify(findSql("INSERT INTO worker_dispatch_outbox")?.params)).not.toContain("secret-app-id");
  });

  it("does not dispatch if the transaction fails", async () => {
    mocks.transaction.mockRejectedValueOnce(new Error("db down"));
    await expect(enqueueBrowserApplyWithOutbox("user-1", {})).rejects.toThrow("db down");
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });
});

describe("dispatchBrowserApplyOutbox", () => {
  it("claims the pending row, dispatches after commit and records acceptance", async () => {
    const outcome = await dispatchBrowserApplyOutbox(TASK_ID);

    expect(outcome.ok).toBe(true);
    expect(outcome.state).toBe("accepted");
    expect(outcome.attempts).toBe(1);
    expect(outcome.errorCategory).toBeNull();

    const claim = findSql("SET state='leased'");
    expect(claim?.sql).toContain("state='pending'");
    expect(claim?.params).toContain(OUTBOX_ID);

    const accepted = findSql("SET state='accepted'");
    expect(accepted).toBeDefined();
    expect(accepted?.params).toContain(NOW);

    expect(mocks.dispatch).toHaveBeenCalledTimes(1);
    expect(mocks.dispatch).toHaveBeenCalledWith();
    expect(mocks.order).toEqual(["dispatch"]);
    expect(mocks.warn).not.toHaveBeenCalled();
  });

  it("records a network failure conservatively as pending with a retry time and no raw error text", async () => {
    mocks.dispatch.mockRejectedValue(new Error(`fetch failed for Bearer ${TOKEN}`));

    const outcome = await dispatchBrowserApplyOutbox(TASK_ID);

    expect(outcome.ok).toBe(false);
    expect(outcome.state).toBe("pending");
    expect(outcome.errorCategory).toBe("network");
    expect(outcome.attempts).toBe(1);

    const failedUpdate = findSql("error_category=?");
    expect(failedUpdate).toBeDefined();
    expect(failedUpdate?.params).toContain("network");
    expect(JSON.stringify(failedUpdate?.params)).not.toContain(TOKEN);
    expect(JSON.stringify(failedUpdate?.params)).not.toContain("fetch failed");
    expect(String(findSql("next_retry_at=?")?.params[0])).toBeTruthy();
    expect(new Date(String(findSql("next_retry_at=?")?.params[0])).getTime()).toBeGreaterThan(Date.parse(NOW));
    expect(mocks.warn).toHaveBeenCalled();
  });

  it("treats 5xx and 429 as retryable ambiguous outcomes, never as success", async () => {
    for (const [status, category] of [[503, "server"], [429, "rate_limited"]] as const) {
      mocks.dispatch.mockResolvedValueOnce({ ok: false, status, error: "GitHub service error (503). Please retry later." });
      const outcome = await dispatchBrowserApplyOutbox(TASK_ID);
      expect(outcome.ok).toBe(false);
      expect(outcome.state).toBe("pending");
      expect(outcome.errorCategory).toBe(category);
      expect(lastSql("error_category=?")?.params).toContain(category);
    }
  });

  it("records deterministic 4xx failures as terminal without a retry time", async () => {
    for (const [status, category] of [[401, "auth"], [403, "auth"], [404, "not_found"], [422, "client"]] as const) {
      mocks.dispatch.mockResolvedValueOnce({ ok: false, status, error: "GitHub rejected the worker dispatch (422)." });
      const outcome = await dispatchBrowserApplyOutbox(TASK_ID);
      expect(outcome.ok).toBe(false);
      expect(outcome.state).toBe("failed");
      expect(outcome.errorCategory).toBe(category);
      const params = lastSql("error_category=?")?.params ?? [];
      expect(params).toContain(category);
      expect(params).not.toContain("rejected");
    }
  });

  it("does not dispatch when the atomic claim loses the race", async () => {
    mocks.run.mockImplementationOnce(async () => ({ changes: 0 }));
    const outcome = await dispatchBrowserApplyOutbox(TASK_ID);
    expect(outcome.claimed).toBe(false);
    expect(outcome.state).toBe("leased");
    expect(mocks.dispatch).not.toHaveBeenCalled();
    expect(sqlCalls().some((call) => call.sql.includes("SET state='accepted'"))).toBe(false);
  });

  it("stops retrying after the attempt cap", async () => {
    mocks.get.mockResolvedValue(pendingRow({ attempts: 5 }));
    const outcome = await dispatchBrowserApplyOutbox(TASK_ID);
    expect(outcome.state).toBe("failed");
    expect(outcome.errorCategory).toBe("exhausted");
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it("never persists raw error strings or tokens from a dispatch failure", async () => {
    const raw = `Bearer ${TOKEN} at https://api.github.test/secret-path`;
    mocks.dispatch.mockResolvedValue({ ok: false, status: 500, error: raw });
    await dispatchBrowserApplyOutbox(TASK_ID);
    expect(JSON.stringify(sqlCalls())).not.toContain(TOKEN);
    expect(JSON.stringify(sqlCalls())).not.toContain("secret-path");
  });

  it("persists the validated run id on the accepted outbox row for this dispatch", async () => {
    mocks.dispatch.mockResolvedValueOnce({ ok: true, status: 201, workflowRunId: "123456789" });

    const outcome = await dispatchBrowserApplyOutbox(TASK_ID);

    expect(outcome).toMatchObject({ ok: true, state: "accepted", claimed: true });
    const accepted = lastSql("SET state='accepted'");
    expect(accepted?.sql).toContain("workflow_run_id=COALESCE(?, workflow_run_id)");
    expect(accepted?.params).toContain("123456789");
    expect(accepted?.params).toContain(OUTBOX_ID);
  });

  it("does not persist a run id when the accepted dispatch had no run details", async () => {
    mocks.dispatch.mockResolvedValueOnce({ ok: true, status: 204, workflowRunId: null });

    await dispatchBrowserApplyOutbox(TASK_ID);

    const accepted = lastSql("SET state='accepted'");
    expect(accepted?.params[2]).toBeNull();
  });

  it("does not mark execution as running or write execution_status on dispatch acceptance", async () => {
    mocks.dispatch.mockResolvedValueOnce({ ok: true, status: 201, workflowRunId: "4242" });

    await dispatchBrowserApplyOutbox(TASK_ID);

    expect(allSqlText()).not.toContain("execution_status");
    expect(allSqlText()).not.toMatch(/execution running/i);
    expect(findSql("SET state='accepted'")?.sql).not.toContain("execution_status");
  });

  it("keeps an ambiguous network outcome retryable with no run id and no acceptance", async () => {
    mocks.dispatch.mockRejectedValueOnce(new Error(`fetch failed for Bearer ${TOKEN}`));

    const outcome = await dispatchBrowserApplyOutbox(TASK_ID);

    expect(outcome).toMatchObject({ ok: false, state: "pending", errorCategory: "network" });
    expect(sqlCalls().some((call) => call.sql.includes("SET state='accepted'"))).toBe(false);
    expect(JSON.stringify(sqlCalls())).not.toContain(TOKEN);
    expect(allSqlText()).not.toContain("workflow_run_id=COALESCE");
  });

  it("never persists a run id from a duplicate dispatch that lost the claim", async () => {
    mocks.run.mockImplementationOnce(async () => ({ changes: 0 }));
    mocks.dispatch.mockResolvedValueOnce({ ok: true, status: 201, workflowRunId: "999999" });

    const outcome = await dispatchBrowserApplyOutbox(TASK_ID);

    expect(outcome.claimed).toBe(false);
    expect(mocks.dispatch).not.toHaveBeenCalled();
    expect(JSON.stringify(sqlCalls())).not.toContain("999999");
  });
});

describe("recoverWorkerDispatchOutbox", () => {
  it("claims only due rows atomically, in a bounded batch, and dispatches each claimed row once", async () => {
    mocks.all.mockImplementation(async (sql: string) => {
      if (String(sql).includes("FROM worker_dispatch_outbox")) {
        return Array.from({ length: 25 }, (_, i) => pendingRow({ id: `obx_${i}`, task_id: `tsk_${i}` }));
      }
      return [];
    });

    const summary = await recoverWorkerDispatchOutbox({ batchSize: 3 });

    expect(summary.scanned).toBeGreaterThan(0);
    expect(mocks.dispatch).toHaveBeenCalledTimes(3);
    expect(sqlCalls().filter((call) => call.sql.includes("SET state='leased'")).length).toBeGreaterThanOrEqual(3);
    expect(allSqlText()).not.toMatch(/DELETE\s+FROM/i);
    // Existing queued tasks are never mutated or deleted.
    expect(allSqlText()).not.toMatch(/UPDATE automation_tasks SET status/i);
  });

  it("re-queues expired leases and retryable failed rows only after a guarded update", async () => {
    mocks.all.mockImplementation(async (sql: string) => {
      if (String(sql).includes("FROM worker_dispatch_outbox")) {
        return [
          pendingRow({ id: "obx_lease", task_id: "tsk_lease", state: "leased", updated_at: "2026-11-28T09:00:00.000Z" }),
          pendingRow({ id: "obx_failed", task_id: "tsk_failed", state: "failed", next_retry_at: NOW }),
        ];
      }
      return [];
    });

    await recoverWorkerDispatchOutbox();

    const requeue = findSql("SET state='pending'");
    expect(requeue).toBeDefined();
    expect(requeue?.sql).toContain("state='leased'");
    expect(requeue?.sql).toContain("state='failed'");
    expect(mocks.dispatch).toHaveBeenCalledTimes(2);
  });

  it("creates an outbox row for an orphaned queued browser task without touching the task", async () => {
    mocks.all.mockImplementation(async (sql: string) => {
      if (String(sql).includes("FROM worker_dispatch_outbox")) return [];
      if (String(sql).includes("FROM automation_tasks")) return [{ id: "tsk_orphan" }];
      return [];
    });
    mocks.get.mockResolvedValue(pendingRow({ id: "obx_orphan", task_id: "tsk_orphan" }));

    const summary = await recoverWorkerDispatchOutbox({ batchSize: 1 });

    const insert = findSql("INSERT INTO worker_dispatch_outbox");
    expect(insert).toBeDefined();
    expect(insert?.params).toContain("tsk_orphan");
    expect(insert?.sql).toContain("ON CONFLICT");
    expect(summary.orphaned).toBe(1);
    expect(allSqlText()).not.toMatch(/DELETE\s+FROM/i);
    expect(allSqlText()).not.toMatch(/UPDATE automation_tasks/i);
  });

  it("does not re-dispatch a fresh lease", async () => {
    mocks.all.mockResolvedValue([]);
    const summary = await recoverWorkerDispatchOutbox();
    expect(summary.claimed).toBe(0);
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it("never assumes success when a recovery dispatch fails ambiguously", async () => {
    mocks.all.mockImplementation(async (sql: string) =>
      String(sql).includes("FROM worker_dispatch_outbox") ? [pendingRow()] : [],
    );
    mocks.dispatch.mockResolvedValue({ ok: false, status: 500, error: "server error" });

    const summary = await recoverWorkerDispatchOutbox();
    expect(summary.accepted).toBe(0);
    expect(summary.retryable).toBe(1);
    expect(findSql("error_category=?")?.params).toContain("server");
  });

  it("associates each accepted batch row with its own dispatch run id, never the newest repo run", async () => {
    mocks.all.mockImplementation(async (sql: string) => {
      if (String(sql).includes("FROM worker_dispatch_outbox")) {
        return [
          pendingRow({ id: "obx_a", task_id: "tsk_a" }),
          pendingRow({ id: "obx_b", task_id: "tsk_b" }),
        ];
      }
      return [];
    });
    let counter = 0;
    mocks.dispatch.mockImplementation(async () => ({
      ok: true,
      status: 201,
      workflowRunId: `run_${++counter}`,
    }));

    const summary = await recoverWorkerDispatchOutbox({ batchSize: 2 });

    expect(summary.accepted).toBe(2);
    const accepted = sqlCalls().filter((call) => call.sql.includes("SET state='accepted'"));
    expect(accepted).toHaveLength(2);
    expect(accepted[0].params).toContain("obx_a");
    expect(accepted[0].params).toContain("run_1");
    expect(accepted[1].params).toContain("obx_b");
    expect(accepted[1].params).toContain("run_2");
    expect(allSqlText()).not.toMatch(/SELECT[^;]*workflow_run_id[^;]*ORDER BY/i);
  });

  it("never accepts a recovery row whose dispatch outcome is an ambiguous throw", async () => {
    mocks.all.mockImplementation(async (sql: string) =>
      String(sql).includes("FROM worker_dispatch_outbox") ? [pendingRow()] : [],
    );
    mocks.dispatch.mockRejectedValueOnce(new Error(`network failed for Bearer ${TOKEN}`));

    const summary = await recoverWorkerDispatchOutbox();

    expect(summary.accepted).toBe(0);
    expect(summary.retryable).toBe(1);
    expect(allSqlText()).not.toContain("workflow_run_id=COALESCE");
    expect(JSON.stringify(sqlCalls())).not.toContain(TOKEN);
  });
});
