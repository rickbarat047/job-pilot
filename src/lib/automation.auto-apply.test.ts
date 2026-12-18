import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  all: vi.fn(),
  get: vi.fn(),
  run: vi.fn(),
  createNotification: vi.fn(async (..._args: unknown[]) => undefined),
  getPermissionsForUser: vi.fn(),
}));

vi.mock("./db", () => ({
  affectedRows: (result: { changes?: number; rowCount?: number }) => result?.changes ?? result?.rowCount ?? 0,
  all: mocks.all,
  get: mocks.get,
  newId: () => "id-test",
  nowIso: () => "2026-12-18T00:00:00.000Z",
  parseJson: (value: unknown, fallback: unknown) =>
    typeof value === "string" ? JSON.parse(value) : value ?? fallback,
  run: mocks.run,
}));

vi.mock("./discovery", () => ({ runDiscovery: vi.fn(async () => undefined) }));
vi.mock("./companies/check", () => ({ checkCompanyCareerPage: vi.fn(async () => undefined) }));
vi.mock("./repositories", () => ({
  createNotification: mocks.createNotification,
  getPermissionsForUser: mocks.getPermissionsForUser,
}));

import { runAutoApplyReviewNotifications } from "./automation";

function permissions(overrides: Record<string, unknown> = {}) {
  return {
    autonomyLevel: 4,
    searchJobs: "automatic",
    analyzeJobs: "automatic",
    matchJobs: "automatic",
    generateResumes: "automatic",
    generateCoverLetters: "automatic",
    saveDrafts: "automatic",
    submitApplications: "automatic",
    sendRecruiterEmails: "automatic",
    answerSensitiveQuestions: "approval",
    acceptOffers: "never",
    sharePersonalInfo: "approval",
    autoApplyCategories: ["engineering"],
    autoApplyMinScore: 85,
    allowDuplicateApplications: false,
    demoMode: false,
    ...overrides,
  };
}

function setup(applicationState = "Draft Ready") {
  mocks.all.mockReset();
  mocks.get.mockReset();
  mocks.run.mockReset();
  mocks.createNotification.mockReset();
  mocks.getPermissionsForUser.mockReset();
  mocks.getPermissionsForUser.mockResolvedValue(permissions());
  mocks.all.mockResolvedValue([
    { job_id: "job-1", overall_score: 95, title: "Software Engineer", role_family: "Engineering" },
  ]);
  mocks.get.mockImplementation(async (sql: string) => {
    if (sql.includes("FROM applications")) return { id: "app-1", state: applicationState };
    if (sql.includes("FROM notifications")) return undefined;
    if (sql.includes("application_questions")) return { c: 0 };
    return undefined;
  });
  mocks.run.mockResolvedValue({ changes: 1 });
}

function mutationSql(): string[] {
  return mocks.run.mock.calls.map(([sql]) => String(sql));
}

describe("level-4 auto-apply is review-only", () => {
  beforeEach(() => setup());

  it("never approves or submits a Draft Ready application; it only notifies", async () => {
    const result = await runAutoApplyReviewNotifications("user-1");
    expect(result).toEqual({ notified: 1 });
    expect(mocks.createNotification).toHaveBeenCalledTimes(1);
    expect(mocks.createNotification.mock.calls[0][2]).toContain("review");
    // No state mutation and no task enqueue of any kind.
    expect(mutationSql().some((sql) => sql.includes("UPDATE applications"))).toBe(false);
    expect(mutationSql().some((sql) => sql.includes("INSERT INTO automation_tasks"))).toBe(false);
    expect(mutationSql().some((sql) => sql.includes("application_events"))).toBe(false);
  });

  it("does nothing when categories are empty (empty means none, not all)", async () => {
    mocks.getPermissionsForUser.mockResolvedValue(permissions({ autoApplyCategories: [] }));
    const result = await runAutoApplyReviewNotifications("user-1");
    expect(result).toEqual({ notified: 0 });
    expect(mocks.createNotification).not.toHaveBeenCalled();
    expect(mocks.all).not.toHaveBeenCalled();
  });

  it("does nothing for a role family outside the chosen categories", async () => {
    mocks.all.mockResolvedValue([
      { job_id: "job-1", overall_score: 95, title: "Designer", role_family: "Design" },
    ]);
    const result = await runAutoApplyReviewNotifications("user-1");
    expect(result).toEqual({ notified: 0 });
    expect(mocks.createNotification).not.toHaveBeenCalled();
  });

  it("performs no automation action in demo mode", async () => {
    mocks.getPermissionsForUser.mockResolvedValue(permissions({ demoMode: true }));
    const result = await runAutoApplyReviewNotifications("user-1");
    expect(result).toEqual({ notified: 0 });
    expect(mocks.createNotification).not.toHaveBeenCalled();
    expect(mutationSql()).toHaveLength(0);
  });

  it("respects approval mode: still notify-only, never approve or submit", async () => {
    mocks.getPermissionsForUser.mockResolvedValue(permissions({ submitApplications: "approval" }));
    const result = await runAutoApplyReviewNotifications("user-1");
    expect(result).toEqual({ notified: 1 });
    expect(mutationSql().some((sql) => sql.includes("UPDATE applications"))).toBe(false);
    expect(mutationSql().some((sql) => sql.includes("INSERT INTO automation_tasks"))).toBe(false);
  });

  it("leaves an already-Approved application for the user's explicit submit", async () => {
    setup("Approved");
    const result = await runAutoApplyReviewNotifications("user-1");
    expect(result).toEqual({ notified: 0 });
    expect(mocks.createNotification).not.toHaveBeenCalled();
    expect(mutationSql()).toHaveLength(0);
  });

  it("does not duplicate an unread review notification", async () => {
    mocks.get.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM applications")) return { id: "app-1", state: "Draft Ready" };
      if (sql.includes("FROM notifications")) return { id: "ntf-1" };
      return undefined;
    });
    const result = await runAutoApplyReviewNotifications("user-1");
    expect(result).toEqual({ notified: 0 });
    expect(mocks.createNotification).not.toHaveBeenCalled();
  });

  it("refuses below autonomy level 4", async () => {
    mocks.getPermissionsForUser.mockResolvedValue(permissions({ autonomyLevel: 3 }));
    await expect(runAutoApplyReviewNotifications("user-1")).rejects.toThrow(/level 4/);
    expect(mocks.createNotification).not.toHaveBeenCalled();
  });
});
