/**
 * JP-036: execution reporting must never claim success when nothing was
 * persisted. A worker report without a run id, or one that matches no outbox
 * row, is a correlation failure and must be visible to the reporter.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const runMock = vi.fn();
const affectedRowsMock = vi.fn((result: unknown) => {
  const rowCount = (result as { rowCount?: number } | null)?.rowCount;
  return typeof rowCount === "number" ? rowCount : 0;
});
const verifyWorkerTokenMock = vi.fn((_request: unknown) => true);

vi.mock("@/lib/db", () => ({
  run: (...args: unknown[]) => runMock(...args),
  affectedRows: (result: unknown) => affectedRowsMock(result),
}));

vi.mock("@/lib/worker-auth", () => ({
  verifyWorkerToken: (request: unknown) => verifyWorkerTokenMock(request),
}));

import { POST } from "./route";

function executionRequest(body: Record<string, unknown>): Request {
  return new Request("http://localhost/api/automation/worker/execution", {
    method: "POST",
    headers: { "content-type": "application/json", "x-worker-token": "test-token" },
    body: JSON.stringify(body),
  });
}

const validReport = {
  workflowRunId: "123456789",
  executionStatus: "completed",
  tasksProcessed: 2,
  tasksSucceeded: 1,
  tasksFailed: 1,
  errorCategory: "none",
  startedAt: "2026-12-05T00:00:00.000Z",
  completedAt: "2026-12-05T00:05:00.000Z",
};

describe("worker execution reporting truthfulness", () => {
  beforeEach(() => {
    runMock.mockReset();
    affectedRowsMock.mockClear();
    verifyWorkerTokenMock.mockReset();
    verifyWorkerTokenMock.mockReturnValue(true);
  });

  it("rejects a report with no run id and performs no database write", async () => {
    const response = await POST(executionRequest({ ...validReport, workflowRunId: null }));
    const body = await response.json();

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(body.ok).toBe(false);
    expect(runMock).not.toHaveBeenCalled();
  });

  it("rejects a report that cannot be correlated to an outbox row", async () => {
    runMock.mockResolvedValue({ rowCount: 0 });
    const response = await POST(executionRequest(validReport));
    const body = await response.json();

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(body).toMatchObject({ ok: false, updated: 0 });
  });

  it("accepts a correlated report and returns the real update count", async () => {
    runMock.mockResolvedValue({ rowCount: 1 });
    const response = await POST(executionRequest(validReport));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ ok: true, updated: 1 });
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(String(runMock.mock.calls[0][0])).toContain("WHERE workflow_run_id = ?");
    expect(runMock.mock.calls[0][1]).toContain("123456789");
  });

  it("still rejects an unauthenticated report", async () => {
    verifyWorkerTokenMock.mockReturnValue(false);
    const response = await POST(executionRequest(validReport));

    expect(response.status).toBe(401);
    expect(runMock).not.toHaveBeenCalled();
  });
});
