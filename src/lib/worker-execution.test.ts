import { describe, it, expect, vi } from "vitest";
import {
  EXECUTION_ENDPOINT,
  resolveWorkflowRunId,
  sanitizeErrorCategory,
  buildExecutionBody,
  createExecutionReporter,
  createNoopExecutionReporter,
} from "./worker-execution";
import type { ErrorCategory, ExecutionStatus } from "./worker-execution";

// The execution reporter is a best-effort, header-only client. Every test here
// is pure or uses an injected fetch — no network, credentials or database.

function okResponse(status = 200) {
  return { ok: true, status } as any;
}

function headerOnlyFetch(status = 200) {
  return vi.fn(async (_url: string, _init: any) => okResponse(status));
}

const ALL_CATEGORIES: ErrorCategory[] = [
  "none",
  "auth",
  "network",
  "http_4xx",
  "http_5xx",
  "timeout",
  "execution",
  "unknown",
];

describe("worker execution - workflow run id", () => {
  it("reads a numeric GITHUB_RUN_ID from the environment", () => {
    expect(resolveWorkflowRunId({ GITHUB_RUN_ID: "123456789" })).toBe("123456789");
  });

  it("trims whitespace around the run id", () => {
    expect(resolveWorkflowRunId({ GITHUB_RUN_ID: "  42  " })).toBe("42");
  });

  it("returns null for missing, empty, non-numeric or oversized ids", () => {
    expect(resolveWorkflowRunId({})).toBeNull();
    expect(resolveWorkflowRunId({ GITHUB_RUN_ID: "" })).toBeNull();
    expect(resolveWorkflowRunId({ GITHUB_RUN_ID: "abc" })).toBeNull();
    expect(resolveWorkflowRunId({ GITHUB_RUN_ID: "1e3" })).toBeNull();
    expect(resolveWorkflowRunId({ GITHUB_RUN_ID: "123456789012345678901" })).toBeNull();
  });

  it("never reads or returns unrelated environment values", () => {
    const env = {
      GITHUB_RUN_ID: "77",
      EMAIL: "someone@example.com",
      WORKER_TOKEN: "super-secret",
      CANDIDATE_NAME: "Jane Doe",
    };
    expect(resolveWorkflowRunId(env)).toBe("77");
    expect(JSON.stringify(resolveWorkflowRunId(env))).not.toContain("super-secret");
  });
});

describe("worker execution - error category sanitization", () => {
  it("maps HTTP statuses to a small fixed enum", () => {
    expect(sanitizeErrorCategory({ status: 401 })).toBe("auth");
    expect(sanitizeErrorCategory({ status: 403 })).toBe("auth");
    expect(sanitizeErrorCategory({ status: 404 })).toBe("http_4xx");
    expect(sanitizeErrorCategory({ status: 422 })).toBe("http_4xx");
    expect(sanitizeErrorCategory({ status: 500 })).toBe("http_5xx");
    expect(sanitizeErrorCategory({ status: 503 })).toBe("http_5xx");
    expect(sanitizeErrorCategory({ status: 408 })).toBe("timeout");
  });

  it("maps message keywords without ever echoing the message", () => {
    expect(sanitizeErrorCategory(new Error("browser timeout after 120000ms"))).toBe("timeout");
    expect(sanitizeErrorCategory(new Error("fetch failed ECONNRESET"))).toBe("network");
    expect(sanitizeErrorCategory(new Error("Invalid worker token"))).toBe("auth");
    expect(sanitizeErrorCategory(new Error("some weird upstream 502 bad gateway"))).toBe("http_5xx");
  });

  it("uses none/unknown for absent or unclassifiable errors", () => {
    expect(sanitizeErrorCategory(undefined)).toBe("none");
    expect(sanitizeErrorCategory(null)).toBe("none");
    expect(sanitizeErrorCategory(new Error("jane.doe@example.com applied to job"))).toBe("unknown");
  });

  it("always returns a value from the allowed category set (never raw PII)", () => {
    const messages = [
      "jane@example.com",
      "candidate resume.pdf",
      "secret-token-value",
      new Error("POST /x -> 401: Unauthorized"),
      { status: 500, message: "private detail" },
    ];
    for (const input of messages) {
      const category = sanitizeErrorCategory(input);
      expect(ALL_CATEGORIES).toContain(category);
      expect(category).not.toMatch(/@|resume|secret|private|detail/i);
    }
  });
});

describe("worker execution - body whitelist", () => {
  it("includes only whitelisted fields and drops PII, token and task payloads", () => {
    const body: any = buildExecutionBody({
      workflowRunId: "123",
      executionStatus: "completed",
      tasksProcessed: 3,
      tasksSucceeded: 2,
      tasksFailed: 1,
      errorCategory: "none",
      startedAt: 1_700_000_000_000,
      completedAt: 1_700_000_006_000,
      // Deliberate extra keys must be dropped by the whitelist builder.
      email: "jane@example.com",
      token: "super-secret",
      candidate: { name: "Jane Doe" },
      task: { id: "t1", payload: "private" },
    } as any);

    expect(Object.keys(body).sort()).toEqual([
      "completedAt",
      "errorCategory",
      "executionStatus",
      "startedAt",
      "tasksFailed",
      "tasksProcessed",
      "tasksSucceeded",
      "workflowRunId",
    ]);
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain("jane@example.com");
    expect(serialized).not.toContain("super-secret");
    expect(serialized).not.toContain("Jane Doe");
    expect(serialized).not.toContain("private");
  });

  it("clamps counters to non-negative integers", () => {
    const body = buildExecutionBody({
      tasksProcessed: -5 as any,
      tasksSucceeded: Number.NaN,
      tasksFailed: 2.9,
    });
    expect(body.tasksProcessed).toBe(0);
    expect(body.tasksSucceeded).toBe(0);
    expect(body.tasksFailed).toBe(2);
  });

  it("falls back for invalid status and category values", () => {
    const body = buildExecutionBody({
      executionStatus: "bogus" as ExecutionStatus,
      errorCategory: "raw error message" as ErrorCategory,
    });
    expect(body.executionStatus).toBe("starting");
    expect(body.errorCategory).toBe("unknown");
  });

  it("sanitizes the run id and converts timestamps to ISO strings or null", () => {
    const valid = buildExecutionBody({
      workflowRunId: " 987 ",
      startedAt: 1_700_000_000_000,
      completedAt: Number.NaN,
    });
    expect(valid.workflowRunId).toBe("987");
    expect(valid.startedAt).toBe(new Date(1_700_000_000_000).toISOString());
    expect(valid.completedAt).toBeNull();

    const invalid = buildExecutionBody({ workflowRunId: "drop table; --", startedAt: undefined });
    expect(invalid.workflowRunId).toBeNull();
    expect(invalid.startedAt).toBeNull();
  });
});

describe("worker execution - reporter", () => {
  it("posts a starting record with the token in a header only", async () => {
    const fetchImpl = headerOnlyFetch();
    const reporter = createExecutionReporter({
      baseUrl: "https://app.example.test/",
      token: "s3cr3t",
      fetchImpl,
      now: () => 1_700_000_000_000,
      workflowRunId: "123",
    });

    await reporter.start();

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(`https://app.example.test${EXECUTION_ENDPOINT}`);
    expect(init.method).toBe("POST");
    expect(init.headers["x-worker-token"]).toBe("s3cr3t");
    const body = JSON.parse(init.body);
    expect(body.executionStatus).toBe("starting");
    expect(body.workflowRunId).toBe("123");
    expect(JSON.stringify(body)).not.toContain("s3cr3t");
  });

  it("posts a completion record with sanitized counters, status and category", async () => {
    const fetchImpl = headerOnlyFetch();
    const reporter = createExecutionReporter({
      baseUrl: "https://app.example.test",
      token: "t",
      fetchImpl,
      now: () => 1_700_000_010_000,
      workflowRunId: "123",
    });
    await reporter.start(1_700_000_000_000);

    await reporter.complete({
      executionStatus: "failed",
      tasksProcessed: 4,
      tasksSucceeded: 3,
      tasksFailed: 1,
      error: new Error("fetch failed ECONNRESET"),
      // @ts-expect-error extra keys must not leak
      email: "jane@example.com",
    });

    const [, init] = fetchImpl.mock.calls[1];
    const body = JSON.parse(init.body);
    expect(body.executionStatus).toBe("failed");
    expect(body.tasksProcessed).toBe(4);
    expect(body.tasksSucceeded).toBe(3);
    expect(body.tasksFailed).toBe(1);
    expect(body.errorCategory).toBe("network");
    expect(body.startedAt).toBe(new Date(1_700_000_000_000).toISOString());
    expect(JSON.stringify(body)).not.toContain("jane@example.com");
    expect(JSON.stringify(body)).not.toContain("ECONNRESET");
  });

  it("never throws on network failure or a non-2xx response", async () => {
    const onError = vi.fn();
    const networkFetch = vi.fn(async () => {
      throw new Error("ECONNRESET with token t");
    });
    const throwingReporter = createExecutionReporter({
      baseUrl: "https://app.example.test",
      token: "t",
      fetchImpl: networkFetch as any,
      onError,
    });

    await expect(throwingReporter.start()).resolves.toBeUndefined();
    await expect(
      throwingReporter.complete({ executionStatus: "completed", error: new Error("boom") }),
    ).resolves.toBeUndefined();
    expect(onError).toHaveBeenCalledWith("network");

    const onError2 = vi.fn();
    const httpReporter = createExecutionReporter({
      baseUrl: "https://app.example.test",
      token: "t",
      fetchImpl: (async () => ({ ok: false, status: 503 })) as any,
      onError: onError2,
    });
    await expect(httpReporter.complete({ executionStatus: "completed" })).resolves.toBeUndefined();
    expect(onError2).toHaveBeenCalledWith("http_5xx");
  });

  it("reads the run id from the environment when none is supplied", async () => {
    const fetchImpl = headerOnlyFetch();
    const reporter = createExecutionReporter({
      baseUrl: "https://app.example.test",
      token: "t",
      fetchImpl,
      env: { GITHUB_RUN_ID: "555" },
    });
    await reporter.start();
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.workflowRunId).toBe("555");
  });

  it("provides a safe no-op reporter", async () => {
    const noop = createNoopExecutionReporter();
    await expect(noop.start()).resolves.toBeUndefined();
    await expect(noop.complete({ executionStatus: "completed" })).resolves.toBeUndefined();
  });
});
