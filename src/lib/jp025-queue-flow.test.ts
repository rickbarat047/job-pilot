import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserPermissions } from "@/lib/permissions";

/**
 * JP-025: browser submissions are queue-first. The GitHub dispatch is only a
 * signal to an on-demand worker; a fresh heartbeat is not required to accept
 * an approved application. Everything here is mocked — no network, database,
 * credentials or browser APIs are involved.
 */
const mocks = vi.hoisted(() => ({
  dbAll: vi.fn(),
  dbGet: vi.fn(),
  dbRun: vi.fn(),
  dbNewId: vi.fn(),
  dbNowIso: vi.fn(),
  requireApiUser: vi.fn(),
  getApplicationDetail: vi.fn(),
  getPermissionsForUser: vi.fn(),
  createNotification: vi.fn(),
  sendApplicationEmail: vi.fn(),
  checkRateLimit: vi.fn(),
  clientIp: vi.fn(),
  relativeStoragePath: vi.fn(),
  resolveStorageProvider: vi.fn(),
  isAIEnabled: vi.fn(),
  workerIsOnline: vi.fn(),
  workerStatusSnapshot: vi.fn(),
  isWorkerDispatchConfigured: vi.fn(),
  dispatchBrowserWorker: vi.fn(),
  loggerInfo: vi.fn(),
  loggerWarn: vi.fn(),
  loggerError: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  all: mocks.dbAll,
  get: mocks.dbGet,
  run: mocks.dbRun,
  newId: mocks.dbNewId,
  nowIso: mocks.dbNowIso,
  getDb: vi.fn(),
  parseJson: (value: unknown, fallback: unknown) => {
    if (value === null || value === undefined) return fallback;
    if (typeof value === "string") {
      if (!value) return fallback;
      try {
        return JSON.parse(value);
      } catch {
        return fallback;
      }
    }
    return value;
  },
}));
vi.mock("@/lib/auth", () => ({ requireApiUser: mocks.requireApiUser }));
vi.mock("@/lib/repositories", () => ({
  getApplicationDetail: mocks.getApplicationDetail,
  getPermissionsForUser: mocks.getPermissionsForUser,
  createNotification: mocks.createNotification,
}));
vi.mock("@/lib/email", () => ({ sendApplicationEmail: mocks.sendApplicationEmail }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: mocks.checkRateLimit, clientIp: mocks.clientIp }));
vi.mock("@/lib/storage", () => ({
  relativeStoragePath: mocks.relativeStoragePath,
  resolveStorageProvider: mocks.resolveStorageProvider,
}));
vi.mock("@/lib/ai/provider", () => ({ isAIEnabled: mocks.isAIEnabled }));
vi.mock("@/lib/worker-dispatch", () => ({
  isWorkerDispatchConfigured: mocks.isWorkerDispatchConfigured,
  dispatchBrowserWorker: mocks.dispatchBrowserWorker,
}));
vi.mock("@/lib/logger", () => ({
  logger: { info: mocks.loggerInfo, warn: mocks.loggerWarn, error: mocks.loggerError },
}));
// Keep the real queue/enqueue and auto-apply logic, but replace every heartbeat
// probe: these tests prove the heartbeat is no longer a gate for browser work.
vi.mock("@/lib/automation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/automation")>();
  return {
    ...actual,
    workerIsOnline: mocks.workerIsOnline,
    workerStatusSnapshot: mocks.workerStatusSnapshot,
  };
});

import { POST } from "@/app/api/applications/[id]/submit/route";
import { GET } from "@/app/api/health/route";
import { processAutomationTasks } from "@/lib/automation";

const USER_ID = "user-1";
const APP_ID = "app-1";
const JOB_ID = "job-1";
const NOW = "2026-11-27T10:00:00.000Z";
const STALE_HEARTBEAT = "2026-11-20T00:00:00.000Z";

const permissions: UserPermissions = {
  autonomyLevel: 3,
  searchJobs: "automatic",
  analyzeJobs: "automatic",
  matchJobs: "automatic",
  generateResumes: "automatic",
  generateCoverLetters: "automatic",
  saveDrafts: "automatic",
  submitApplications: "approval",
  sendRecruiterEmails: "approval",
  answerSensitiveQuestions: "approval",
  acceptOffers: "never",
  sharePersonalInfo: "approval",
  autoApplyCategories: [],
  autoApplyMinScore: 85,
  allowDuplicateApplications: false,
  demoMode: false,
};

function makeDetail(options: { jobMethod?: string; state?: string } = {}) {
  return {
    application: {
      id: APP_ID,
      state: options.state ?? "Approved",
      jobId: JOB_ID,
      method: "external",
      approvalRequired: true,
    },
    job: {
      id: JOB_ID,
      title: "Engineer",
      method: options.jobMethod ?? "external",
      applicationUrl: "https://example.test/apply",
    },
    documents: [],
    email: { to: "hr@example.test", subject: "Application", body: "Please consider me." },
  };
}

function submitPost(body: Record<string, unknown> = { method: "browser" }) {
  return POST(
    new Request(`http://localhost/api/applications/${APP_ID}/submit`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: APP_ID }) },
  );
}

function runSql(): string[] {
  return mocks.dbRun.mock.calls.map(([sql]) => String(sql));
}

function queuedBrowserInsertCount(): number {
  return mocks.dbRun.mock.calls.filter(([sql, params]) =>
    String(sql).includes("INSERT INTO automation_tasks")
      && String(sql).includes("'queued'")
      && Array.isArray(params)
      && params.includes("browser-apply"),
  ).length;
}

function loggedTaskErrors(): string {
  return mocks.dbRun.mock.calls
    .filter(([sql]) => String(sql).includes("INSERT INTO automation_logs"))
    .map(([, params]) => JSON.stringify(params))
    .join("\n");
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("RESEND_API_KEY", "test-key");
  mocks.dbRun.mockResolvedValue(undefined);
  mocks.dbAll.mockResolvedValue([]);
  mocks.dbGet.mockImplementation(async (sql: string) => {
    if (String(sql).includes("SELECT 1 AS ok")) return { ok: 1 };
    return null;
  });
  let idCounter = 0;
  mocks.dbNewId.mockImplementation((prefix: string) => `${prefix}_${++idCounter}`);
  mocks.dbNowIso.mockReturnValue(NOW);
  mocks.requireApiUser.mockResolvedValue({ id: USER_ID });
  mocks.checkRateLimit.mockResolvedValue({ ok: true });
  mocks.clientIp.mockReturnValue("127.0.0.1");
  mocks.getApplicationDetail.mockImplementation(async () => makeDetail());
  mocks.getPermissionsForUser.mockResolvedValue({ ...permissions });
  mocks.sendApplicationEmail.mockResolvedValue({ ok: true, messageId: "msg-1" });
  mocks.resolveStorageProvider.mockReturnValue("sqlite");
  mocks.isAIEnabled.mockReturnValue(true);
  mocks.workerIsOnline.mockResolvedValue(false);
  mocks.workerStatusSnapshot.mockResolvedValue({
    status: "offline",
    lastHeartbeat: STALE_HEARTBEAT,
    meta: {},
    online: false,
    recentlySeen: true,
    processing: false,
    leaseExpiresAt: null,
  });
  mocks.isWorkerDispatchConfigured.mockReturnValue(true);
  mocks.dispatchBrowserWorker.mockResolvedValue({ ok: true, status: 204 });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("browser submit - queue-first with an idle cloud worker", () => {
  it("accepts an approved browser application while the heartbeat is offline and dispatch is configured", async () => {
    const response = await submitPost();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ ok: true, state: "Applying", method: "browser", taskId: "tsk_1" });

    // No fresh-heartbeat gate on the browser path.
    expect(mocks.workerIsOnline).not.toHaveBeenCalled();
    expect(mocks.isWorkerDispatchConfigured).toHaveBeenCalledTimes(1);

    // The queue is authoritative: insert stays queued, no processing mark.
    expect(queuedBrowserInsertCount()).toBe(1);
    expect(runSql().some((sql) => sql.includes("UPDATE applications SET state='Applying'"))).toBe(true);
    expect(runSql().some((sql) => sql.includes("application.browser_queued"))).toBe(true);
    expect(runSql().some((sql) => sql.includes("state='Applied'"))).toBe(false);
    expect(runSql().some((sql) => /status\s*=\s*'(running|processing|succeeded)'/.test(sql))).toBe(false);

    const queuedEvent = mocks.dbRun.mock.calls.find(([sql]) => String(sql).includes("application.browser_queued"));
    expect(String(queuedEvent?.[1])).toContain("tsk_1");

    // Dispatch is a signal only: called once, with no candidate/application data.
    expect(mocks.dispatchBrowserWorker).toHaveBeenCalledTimes(1);
    expect(mocks.dispatchBrowserWorker).toHaveBeenCalledWith();
  });

  it("preserves approval, autonomy and demo-mode checks", async () => {
    mocks.getPermissionsForUser.mockResolvedValue({ ...permissions, demoMode: true });
    const demo = await submitPost();
    expect(demo.status).toBe(400);
    expect(queuedBrowserInsertCount()).toBe(0);
    expect(mocks.dispatchBrowserWorker).not.toHaveBeenCalled();

    mocks.getPermissionsForUser.mockResolvedValue({ ...permissions });
    mocks.getApplicationDetail.mockImplementation(async () => makeDetail({ state: "Draft Ready" }));
    const unapproved = await submitPost();
    expect(unapproved.status).toBe(400);
    expect(queuedBrowserInsertCount()).toBe(0);
    expect(mocks.dispatchBrowserWorker).not.toHaveBeenCalled();

    mocks.getApplicationDetail.mockImplementation(async () => makeDetail());
    mocks.getPermissionsForUser.mockResolvedValue({ ...permissions, autonomyLevel: 2 });
    const lowAutonomy = await submitPost();
    expect(lowAutonomy.status).toBe(400);
    expect(queuedBrowserInsertCount()).toBe(0);
    expect(mocks.dispatchBrowserWorker).not.toHaveBeenCalled();
  });

  it("returns a manual fallback without queueing or dispatching when dispatch is not configured", async () => {
    mocks.isWorkerDispatchConfigured.mockReturnValue(false);
    const response = await submitPost();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.fallback).toBe("manual");
    expect(body.error).toMatch(/not configured/i);
    expect(queuedBrowserInsertCount()).toBe(0);
    expect(mocks.dispatchBrowserWorker).not.toHaveBeenCalled();
  });

  it("does not dispatch for email submissions", async () => {
    mocks.getApplicationDetail.mockImplementation(async () => makeDetail({ jobMethod: "email" }));
    const response = await submitPost({});
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ ok: true, state: "Applied", method: "email" });
    expect(mocks.dispatchBrowserWorker).not.toHaveBeenCalled();
    expect(queuedBrowserInsertCount()).toBe(0);
  });

  it("does not dispatch for external/manual submissions", async () => {
    const response = await submitPost({});
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({
      ok: true,
      state: "Approved",
      method: "external",
      requiresManual: true,
      applicationUrl: "https://example.test/apply",
    });
    expect(mocks.dispatchBrowserWorker).not.toHaveBeenCalled();
    expect(queuedBrowserInsertCount()).toBe(0);
  });

  it("keeps the queued task and does not report Applied when dispatch fails", async () => {
    const secret = "ghp_super_secret_dispatch_token";
    mocks.dispatchBrowserWorker.mockRejectedValue(new Error(`request failed for Bearer ${secret}`));

    const response = await submitPost();
    expect(response.status).toBe(200);
    expect((await response.json()).state).toBe("Applying");

    await vi.waitFor(() => expect(mocks.loggerWarn).toHaveBeenCalled());
    expect(JSON.stringify(mocks.loggerWarn.mock.calls)).not.toContain(secret);

    expect(queuedBrowserInsertCount()).toBe(1);
    expect(runSql().some((sql) => sql.includes("UPDATE applications SET state='Applying'"))).toBe(true);
    expect(runSql().some((sql) => sql.includes("state='Applied'"))).toBe(false);
  });

  it("still succeeds when dispatch is accepted but reports ok:false", async () => {
    mocks.dispatchBrowserWorker.mockResolvedValue({ ok: false, status: 403 });
    const response = await submitPost();
    expect(response.status).toBe(200);
    await vi.waitFor(() => expect(mocks.loggerWarn).toHaveBeenCalled());
    expect(queuedBrowserInsertCount()).toBe(1);
  });
});

describe("automatic application path - queue and dispatch", () => {
  function autoApplySetup(overrides: Partial<UserPermissions> = {}) {
    mocks.getPermissionsForUser.mockResolvedValue({
      ...permissions,
      autonomyLevel: 4,
      submitApplications: "automatic",
      ...overrides,
    });
    mocks.dbAll.mockImplementation(async (sql: string) => {
      if (String(sql).includes("FROM automation_tasks")) {
        return [{ id: "tsk-auto", user_id: USER_ID, type: "auto-apply", payload: "{}", attempts: 0, max_attempts: 3 }];
      }
      if (String(sql).includes("FROM job_matches")) {
        return [{ job_id: JOB_ID, overall_score: 95, title: "Engineer", role_family: "engineering" }];
      }
      return [];
    });
    mocks.dbGet.mockImplementation(async (sql: string) => {
      if (String(sql).includes("FROM applications")) return { id: APP_ID, state: "Approved" };
      if (String(sql).includes("SELECT 1 AS ok")) return { ok: 1 };
      return null;
    });
  }

  it("queues an approved auto-apply task and signals the worker without a heartbeat", async () => {
    autoApplySetup();
    const result = await processAutomationTasks(USER_ID, 4);

    expect(result).toEqual({ processed: 1, succeeded: 1, failed: 0 });
    expect(mocks.workerIsOnline).not.toHaveBeenCalled();
    expect(mocks.dispatchBrowserWorker).toHaveBeenCalledTimes(1);
    expect(mocks.dispatchBrowserWorker).toHaveBeenCalledWith();

    expect(queuedBrowserInsertCount()).toBe(1);
    expect(runSql().some((sql) => sql.includes("UPDATE applications SET state='Applying'"))).toBe(true);
    expect(runSql().some((sql) => sql.includes("state='Applied'"))).toBe(false);
  });

  it("does not queue or dispatch when autonomy/approval checks fail", async () => {
    autoApplySetup({ autonomyLevel: 3, submitApplications: "approval" });
    const result = await processAutomationTasks(USER_ID, 4);

    expect(result.failed).toBe(1);
    expect(queuedBrowserInsertCount()).toBe(0);
    expect(mocks.dispatchBrowserWorker).not.toHaveBeenCalled();
    expect(loggedTaskErrors()).toMatch(/requires autonomy level 4/i);
  });

  it("does not queue or dispatch when dispatch is not configured", async () => {
    autoApplySetup();
    mocks.isWorkerDispatchConfigured.mockReturnValue(false);
    const result = await processAutomationTasks(USER_ID, 4);

    expect(result.failed).toBe(1);
    expect(queuedBrowserInsertCount()).toBe(0);
    expect(mocks.dispatchBrowserWorker).not.toHaveBeenCalled();
    expect(loggedTaskErrors()).toMatch(/dispatch is not configured/i);
  });
});

describe("health route - idle cloud worker diagnostics", () => {
  it("reports ok when dispatch is configured even with a stale heartbeat, keeping heartbeat details visible", async () => {
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.worker).toBe("online");
    expect(body.workerDispatchConfigured).toBe(true);
    expect(body.workerDiagnostics.online).toBe(false);
    expect(body.workerDiagnostics.lastHeartbeat).toBe(STALE_HEARTBEAT);
    expect(body.database).toBe("ok");
  });

  it("reports degraded when dispatch is not configured", async () => {
    mocks.isWorkerDispatchConfigured.mockReturnValue(false);
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe("degraded");
    expect(body.worker).toBe("offline");
    expect(body.workerDispatchConfigured).toBe(false);
    expect(body.workerDiagnostics.lastHeartbeat).toBe(STALE_HEARTBEAT);
  });

  it("reports degraded (not error) when the heartbeat probe fails and dispatch is not configured", async () => {
    mocks.isWorkerDispatchConfigured.mockReturnValue(false);
    mocks.workerStatusSnapshot.mockRejectedValue(new Error("heartbeat read failed"));
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe("degraded");
    expect(body.worker).toBe("unavailable");
    expect(body.database).toBe("ok");
  });

  it("keeps 503 only for a database failure", async () => {
    mocks.dbGet.mockRejectedValue(new Error("database down"));
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.status).toBe("error");
    expect(body.database).toBe("unavailable");
  });
});
