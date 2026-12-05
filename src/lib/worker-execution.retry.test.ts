/**
 * JP-037: a worker can report "starting" before the dispatch caller has
 * persisted the GitHub run id on the outbox row. A 409 is a temporary
 * correlation miss, so reporting must retry a bounded number of times before
 * surfacing a sanitized error. No token or raw error text is ever exposed.
 */
import { describe, expect, it, vi } from "vitest";
import { createExecutionReporter } from "./worker-execution";

function response(status: number) {
  return { ok: status >= 200 && status < 300, status };
}

function reporterWith(fetchImpl: any, sleeps: number[] = []) {
  const onError = vi.fn();
  const reporter = createExecutionReporter({
    baseUrl: "https://app.example",
    token: "synthetic-token",
    workflowRunId: "123456789",
    fetchImpl,
    onError,
    sleep: async (ms: number) => {
      sleeps.push(ms);
    },
  });
  return { reporter, onError, sleeps };
}

describe("execution reporter bounded correlation retry", () => {
  it("recovers from an early 409 with a bounded retry and no error report", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(response(409))
      .mockResolvedValueOnce(response(409))
      .mockResolvedValueOnce(response(200));
    const sleeps: number[] = [];
    const { reporter, onError } = reporterWith(fetchImpl, sleeps);

    await expect(reporter.start()).resolves.toBeUndefined();

    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(sleeps).toEqual([250, 500]);
    expect(onError).not.toHaveBeenCalled();
    const headers = fetchImpl.mock.calls[2]?.[1]?.headers as Record<string, string>;
    expect(headers["x-worker-token"]).toBe("synthetic-token");
  });

  it("surfaces a single sanitized error after the retry budget is exhausted", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response(409));
    const { reporter, onError } = reporterWith(fetchImpl);

    await expect(reporter.complete({ executionStatus: "completed" })).resolves.toBeUndefined();

    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith("http_4xx");
  });

  it("does not retry non-correlation failures", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response(503));
    const { reporter, onError } = reporterWith(fetchImpl);

    await reporter.start();

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith("http_5xx");
  });
});
