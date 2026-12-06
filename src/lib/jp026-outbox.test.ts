import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { UserPermissions } from "@/lib/permissions";

/**
 * JP-026 integration seams. All external systems are mocked: no network, no
 * real database, no secrets. Covers submit -> durable outbox -> awaited
 * dispatch, auto-apply, cron recovery wiring, and the shared schema contract.
 */
const TOKEN = "ghp_JP026_route_doNotLeak_2d6f";
const NOW = "2026-11-28T11:00:00.000Z";
const USER_ID = "user-1";
const APP_ID = "app-1";
const JOB_ID = "job-1";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  run: vi.fn(),
  get: vi.fn(),
  all: vi.fn(),
  newId: vi.fn(),
  nowIso: vi.fn(),
  requireApiUser: vi.fn(),
  getApplicationDetail: vi.fn(),
  getPermissionsForUser: vi.fn(),
  createNotification: vi.fn(),
  runDiscovery: vi.fn(),
  checkCompanyCareerPage: vi.fn(),
  dispatch: vi.fn(),
  isConfigured: vi.fn(),
  warn: vi.fn(),
  info: vi.fn(),
  order: [] as string[],
}));

vi.mock("@/lib/db", () => ({
  transaction: mocks.transaction,
  run: mocks.run,
  get: mocks.get,
  all: mocks.all,
  newId: mocks.newId,
  nowIso: mocks.nowIso,
  getDb: vi.fn(),
  parseJson: (value: unknown, fallback: unknown) => {
    if (typeof value === "string") {
      try { return JSON.parse(value); } catch { return fallback; }
    }
    return value ?? fallback;
  },
}));
vi.mock("@/lib/auth", () => ({ requireApiUser: mocks.requireApiUser }));
vi.mock("@/lib/repositories", () => ({
  getApplicationDetail: mocks.getApplicationDetail,
  getPermissionsForUser: mocks.getPermissionsForUser,
  createNotification: mocks.createNotification,
}));
vi.mock("@/lib/email", () => ({ sendApplicationEmail: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: vi.fn(async () => ({ ok: true })),
  clientIp: vi.fn(() => "127.0.0.1"),
}));
vi.mock("@/lib/storage", () => ({
  relativeStoragePath: vi.fn(),
  resolveStorageProvider: vi.fn(() => "sqlite"),
}));
vi.mock("@/lib/worker-dispatch", () => ({
  dispatchBrowserWorker: mocks.dispatch,
  isWorkerDispatchConfigured: mocks.isConfigured,
}));
vi.mock("@/lib/logger", () => ({
  logger: { warn: mocks.warn, info: mocks.info, error: vi.fn() },
}));
vi.mock("@/lib/discovery", () => ({ runDiscovery: mocks.runDiscovery }));
vi.mock("@/lib/companies/check", () => ({ checkCompanyCareerPage: mocks.checkCompanyCareerPage }));

import { POST as submitPostRoute } from "@/app/api/applications/[id]/submit/route";
import { POST as cronRoutePost } from "@/app/api/cron/tick/route";
import { processAutomationTasks } from "@/lib/automation";

const permissions: UserPermissions = {
  autonomyLevel: 4,
  searchJobs: "automatic",
  analyzeJobs: "automatic",
  matchJobs: "automatic",
  generateResumes: "automatic",
  generateCoverLetters: "automatic",
  saveDrafts: "automatic",
  submitApplications: "automatic",
  sendRecruiterEmails: "approval",
  answerSensitiveQuestions: "approval",
  acceptOffers: "never",
  sharePersonalInfo: "approval",
  autoApplyCategories: [],
  autoApplyMinScore: 85,
  allowDuplicateApplications: false,
  demoMode: false,
};

function makeDetail(state = "Approved") {
  return {
    application: { id: APP_ID, state, jobId: JOB_ID, method: "external" },
    job: { id: JOB_ID, title: "Engineer", method: "external", applicationUrl: "https://example.test/apply" },
    documents: [],
    email: { to: "hr@example.test", subject: "Application", body: "Please consider me." },
  };
}

function submit(body: Record<string, unknown> = { method: "browser" }) {
  return submitPostRoute(
    new Request(`http://localhost/api/applications/${APP_ID}/submit`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: APP_ID }) },
  );
}

function sqlCalls(): Array<{ sql: string; params: unknown[] }> {
  return [...mocks.run.mock.calls, ...mocks.transaction.mock.calls.flatMap((call) => {
    const fn = call[0] as (client: { run: typeof mocks.run }) => Promise<unknown>;
    void fn;
    return [];
  })].map(([sql, params]) => ({ sql: String(sql), params: (params ?? []) as unknown[] }));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.order.length = 0;
  let idCounter = 0;
  mocks.newId.mockImplementation((prefix: string) => `${prefix}_${++idCounter}`);
  mocks.nowIso.mockReturnValue(NOW);
  mocks.run.mockResolvedValue(undefined);
  mocks.all.mockResolvedValue([]);
  mocks.get.mockImplementation(async (sql: string) => {
    if (String(sql).includes("worker_dispatch_outbox")) {
      return { id: "obx_2", task_id: "tsk_1", state: "pending", attempts: 0, next_retry_at: NOW };
    }
    if (String(sql).includes("cron_cursor")) return { value: "" };
    return null;
  });
  mocks.warn.mockImplementation(() => {});
  mocks.info.mockImplementation(() => {});
  mocks.requireApiUser.mockResolvedValue({ id: USER_ID });
  mocks.getApplicationDetail.mockImplementation(async () => makeDetail());
  mocks.getPermissionsForUser.mockResolvedValue({ ...permissions });
  mocks.isConfigured.mockReturnValue(true);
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
  mocks.runDiscovery.mockResolvedValue({ added: 0 });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("submit route - durable outbox", () => {
  it("atomically queues the task + outbox row, then awaits dispatch before responding", async () => {
    const response = await submit();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ ok: true, state: "Applying", method: "browser", taskId: "tsk_1" });
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.order).toEqual(["tx-start", "tx-end", "dispatch"]);
    expect(mocks.dispatch).toHaveBeenCalledWith();

    const text = sqlCalls().map((call) => call.sql).join("\n");
    expect(text).toContain("INSERT INTO automation_tasks");
    expect(text).toContain("INSERT INTO worker_dispatch_outbox");
    expect(text).toContain("UPDATE applications SET state='Applying'");
    expect(text).not.toContain("state='Applied'");
  });

  it("keeps the queued task and returns Applying when dispatch fails without leaking the token", async () => {
    mocks.dispatch.mockRejectedValue(new Error(`request failed for Bearer ${TOKEN}`));
    const response = await submit();
    expect(response.status).toBe(200);
    expect((await response.json()).state).toBe("Applying");
    expect(mocks.transaction).toHaveBeenCalledTimes(1);

    const recorded = JSON.stringify(sqlCalls());
    expect(recorded).toContain("network");
    expect(recorded).not.toContain(TOKEN);
    expect(recorded).not.toContain("request failed");
    expect(mocks.warn).toHaveBeenCalled();
    expect(sqlCalls().map((call) => call.sql).join("\n")).not.toContain("state='Applied'");
  });

  it("preserves approval, autonomy, demo and configuration checks", async () => {
    mocks.getApplicationDetail.mockImplementation(async () => makeDetail("Draft Ready"));
    expect((await submit()).status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();

    mocks.getApplicationDetail.mockImplementation(async () => makeDetail());
    mocks.getPermissionsForUser.mockResolvedValue({ ...permissions, demoMode: true });
    expect((await submit()).status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();

    mocks.getPermissionsForUser.mockResolvedValue({ ...permissions, autonomyLevel: 2 });
    expect((await submit()).status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();

    mocks.getPermissionsForUser.mockResolvedValue({ ...permissions });
    mocks.isConfigured.mockReturnValue(false);
    const fallback = await submit();
    expect(fallback.status).toBe(503);
    expect((await fallback.json()).fallback).toBe("manual");
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it("never uses fire-and-forget signalling in the submit route", () => {
    const source = readFileSync(resolve(process.cwd(), "src/app/api/applications/[id]/submit/route.ts"), "utf8");
    expect(source).not.toContain("signalBrowserWorker");
  });
});

describe("auto-apply - durable outbox", () => {
  function setupAutoApply() {
    mocks.all.mockImplementation(async (sql: string) => {
      const text = String(sql);
      if (text.includes("FROM automation_tasks")) {
        return [{ id: "tsk-auto", user_id: USER_ID, type: "auto-apply", payload: "{}", attempts: 0, max_attempts: 3 }];
      }
      if (text.includes("FROM job_matches")) {
        return [{ job_id: JOB_ID, overall_score: 95, title: "Engineer", role_family: "engineering" }];
      }
      return [];
    });
    mocks.get.mockImplementation(async (sql: string) => {
      if (String(sql).includes("FROM applications")) return { id: APP_ID, state: "Approved" };
      if (String(sql).includes("FROM worker_dispatch_outbox")) {
        return { id: "obx_1", task_id: "tsk_1", state: "pending", attempts: 0, next_retry_at: NOW };
      }
      return null;
    });
  }

  it("creates an outbox row and dispatches without a worker heartbeat", async () => {
    setupAutoApply();
    const result = await processAutomationTasks(USER_ID, 4);
    expect(result).toEqual({ processed: 1, succeeded: 1, failed: 0 });
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.dispatch).toHaveBeenCalledTimes(1);
    expect(sqlCalls().map((call) => call.sql).join("\n")).toContain("INSERT INTO worker_dispatch_outbox");
    expect(sqlCalls().map((call) => call.sql).join("\n")).toContain("UPDATE applications SET state='Applying'");
  });

  it("never uses fire-and-forget signalling in automation", () => {
    const source = readFileSync(resolve(process.cwd(), "src/lib/automation.ts"), "utf8");
    expect(source).not.toContain("signalBrowserWorker");
  });
});

describe("cron tick - queue-aware recovery", () => {
  function cronPost() {
    return cronRoutePost(
      new Request("http://localhost/api/cron/tick", {
        method: "POST",
        headers: { "x-cron-secret": "test-secret" },
      }),
    );
  }

  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", "test-secret");
    vi.stubEnv("RESEND_API_KEY", "");
  });

  it("runs recovery each tick and reports its summary", async () => {
    mocks.get.mockImplementation(async (sql: string) => {
      if (String(sql).includes("cron_cursor")) return { value: "" };
      return null;
    });

    const response = await cronPost();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ok).toBe(true);
    expect(body.workerDispatchRecovery).toBeDefined();
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it("does not fail the tick when recovery throws", async () => {
    mocks.all.mockImplementation(async (sql: string) => {
      if (String(sql).includes("worker_dispatch_outbox")) throw new Error("outbox query failed");
      return [];
    });
    const response = await cronPost();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ok).toBe(true);
    expect(body.workerDispatchRecovery.ok).toBe(false);
  });
});

describe("shared schema contract", () => {
  const migration = readFileSync(resolve(process.cwd(), "supabase/migrations/0006_worker_dispatch_outbox.sql"), "utf8");
  const sqlite = readFileSync(resolve(process.cwd(), "src/lib/schema.ts"), "utf8");

  it("defines the outbox with the exact columns and no PII/payload columns", () => {
    for (const column of [
      "id", "task_id", "state", "attempts", "next_retry_at", "last_attempt_at",
      "error_category", "created_at", "updated_at", "workflow_run_id",
      "execution_status", "tasks_processed", "tasks_succeeded", "tasks_failed",
    ]) {
      expect(migration).toMatch(new RegExp(`\\b${column}\\b`, "i"));
      expect(sqlite).toMatch(new RegExp(`\\b${column}\\b`, "i"));
    }
    expect(migration).not.toMatch(/payload|email|candidate|resume/i);
  });

  it("has the state constraint, task foreign key and indexes in both schemas", () => {
    expect(migration.toLowerCase()).toContain("pending");
    expect(migration.toLowerCase()).toContain("leased");
    expect(migration.toLowerCase()).toContain("accepted");
    expect(migration.toLowerCase()).toContain("failed");
    expect(migration).toMatch(/references public\.automation_tasks\(id\)/i);
    expect(sqlite).toMatch(/references automation_tasks\(id\)/i);
    expect(migration.match(/create index/gi)?.length).toBeGreaterThanOrEqual(3);
    expect(sqlite.match(/CREATE INDEX IF NOT EXISTS idx_worker_dispatch_outbox/gi)?.length).toBeGreaterThanOrEqual(3);
  });
});
