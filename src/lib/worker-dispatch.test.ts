import { afterEach, describe, expect, it, vi } from "vitest";
import { dispatchBrowserWorker, isWorkerDispatchConfigured } from "./worker-dispatch";

// The module is server-only and talks to GitHub over fetch. Every test stubs
// global fetch and injects a no-op sleep: no network, no timers, no secrets,
// no database and no browser APIs are involved.
const TOKEN = "ghp_JP025_secretToken_doNotLeak_9f3a2b";
const ENV = { GITHUB_WORKER_DISPATCH_TOKEN: TOKEN };
const EXPECTED_URL =
  "https://api.github.com/repos/rickbarat047/job-pilot/actions/workflows/browser-worker.yml/dispatches";

type CapturedCall = { url: string; init: RequestInit };

function httpResponse(status: number, json?: () => Promise<unknown>): Response {
  const fake: { status: number; ok: boolean; json?: () => Promise<unknown> } = {
    status,
    ok: status >= 200 && status < 300,
  };
  if (json) fake.json = json;
  return fake as unknown as Response;
}

function jsonResponse(status: number, payload: unknown): Response {
  return httpResponse(status, async () => payload);
}

function stubFetch(script: Array<Response | Error>) {
  const calls: CapturedCall[] = [];
  const sleeps: number[] = [];
  const impl = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = script.shift();
    if (next instanceof Error) throw next;
    if (!next) throw new Error("Unexpected fetch call (script exhausted)");
    return next;
  });
  vi.stubGlobal("fetch", impl);
  return { calls, sleeps, impl, sleep: async (ms: number) => { sleeps.push(ms); } };
}

function headersOf(init: RequestInit): Record<string, string> {
  return init.headers as Record<string, string>;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("isWorkerDispatchConfigured", () => {
  it("returns true only when a non-empty token is present in the supplied env", () => {
    expect(isWorkerDispatchConfigured(ENV)).toBe(true);
    expect(isWorkerDispatchConfigured({ GITHUB_WORKER_DISPATCH_TOKEN: "t" })).toBe(true);
  });

  it("returns false for missing, empty, whitespace-only or non-string tokens", () => {
    expect(isWorkerDispatchConfigured({})).toBe(false);
    expect(isWorkerDispatchConfigured({ GITHUB_WORKER_DISPATCH_TOKEN: "" })).toBe(false);
    expect(isWorkerDispatchConfigured({ GITHUB_WORKER_DISPATCH_TOKEN: "   " })).toBe(false);
    expect(isWorkerDispatchConfigured({ GITHUB_WORKER_DISPATCH_TOKEN: 123 as unknown as string })).toBe(false);
  });

  it("defaults to process.env", () => {
    vi.stubEnv("GITHUB_WORKER_DISPATCH_TOKEN", TOKEN);
    expect(isWorkerDispatchConfigured()).toBe(true);
    vi.stubEnv("GITHUB_WORKER_DISPATCH_TOKEN", "");
    expect(isWorkerDispatchConfigured()).toBe(false);
  });
});

describe("dispatchBrowserWorker - exact request shape", () => {
  it("POSTs { ref: 'main', return_run_details: true } to the workflow dispatch URL with the required headers", async () => {
    const h = stubFetch([httpResponse(204)]);
    const result = await dispatchBrowserWorker({ env: ENV, sleep: h.sleep });

    expect(result).toEqual({ ok: true, status: 204, workflowRunId: null });
    expect(h.impl).toHaveBeenCalledTimes(1);
    expect(h.calls).toHaveLength(1);

    const { url, init } = h.calls[0];
    expect(url).toBe(EXPECTED_URL);
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ ref: "main", return_run_details: true }));

    const body = JSON.parse(String(init.body));
    expect(body).toEqual({ ref: "main", return_run_details: true });
    expect(body).not.toHaveProperty("inputs");
    expect(String(init.body)).not.toContain("inputs");
    expect(headersOf(init)).toEqual({
      Authorization: `Bearer ${TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("never includes candidate, application or arbitrary caller data in the body", async () => {
    const h = stubFetch([httpResponse(204)]);
    const options = {
      env: ENV,
      sleep: h.sleep,
      candidateId: "candidate@example.test",
      applicationId: "application-secret-id",
      inputs: { candidateEmail: "candidate@example.test" },
    } as unknown as Parameters<typeof dispatchBrowserWorker>[0];
    await dispatchBrowserWorker(options);
    expect(JSON.parse(String(h.calls[0].init.body))).toEqual({ ref: "main", return_run_details: true });
    expect(JSON.stringify(h.calls[0].init)).not.toContain("application-secret-id");
    expect(JSON.stringify(h.calls[0].init)).not.toContain("candidate@example.test");
  });

  it("uses a bounded AbortSignal.timeout for each attempt", async () => {
    const spy = vi.spyOn(AbortSignal, "timeout");
    const h = stubFetch([httpResponse(204)]);
    await dispatchBrowserWorker({ env: ENV, sleep: h.sleep, timeoutMs: 1234 });
    expect(spy).toHaveBeenCalledWith(1234);
    expect(h.calls[0].init.signal).toBeInstanceOf(AbortSignal);
  });
});

describe("dispatchBrowserWorker - configuration failures", () => {
  it("fails clearly when the token is missing, without calling fetch", async () => {
    const h = stubFetch([]);
    const result = await dispatchBrowserWorker({ env: {}, sleep: h.sleep });
    expect(result.ok).toBe(false);
    expect(result.status).toBeUndefined();
    expect(result.error).toMatch(/GITHUB_WORKER_DISPATCH_TOKEN/);
    expect(h.impl).not.toHaveBeenCalled();
  });

  it("treats a whitespace-only token as missing", async () => {
    const h = stubFetch([]);
    const result = await dispatchBrowserWorker({
      env: { GITHUB_WORKER_DISPATCH_TOKEN: "  \t\n " },
      sleep: h.sleep,
    });
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/GITHUB_WORKER_DISPATCH_TOKEN/);
    expect(h.impl).not.toHaveBeenCalled();
  });

  it("rejects an unsafe URL override before any fetch without leaking the token", async () => {
    const h = stubFetch([]);
    const result = await dispatchBrowserWorker({
      env: { ...ENV, GITHUB_API_URL: "https://attacker.example.test" },
      sleep: h.sleep,
    });
    expect(result.ok).toBe(false);
    expect(h.impl).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain(TOKEN);
  });

  it("honours production from process.env even when the supplied env omits NODE_ENV", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const h = stubFetch([]);
    const result = await dispatchBrowserWorker({
      env: { ...ENV, GITHUB_API_URL: "http://127.0.0.1:4599" },
      sleep: h.sleep,
    });
    expect(result.ok).toBe(false);
    expect(h.impl).not.toHaveBeenCalled();
  });
});

describe("dispatchBrowserWorker - non-retryable statuses", () => {
  for (const status of [401, 403, 404]) {
    it(`does not retry ${status}`, async () => {
      const h = stubFetch([httpResponse(status), httpResponse(204)]);
      const result = await dispatchBrowserWorker({ env: ENV, sleep: h.sleep });
      expect(result.ok).toBe(false);
      expect(result.status).toBe(status);
      expect(h.impl).toHaveBeenCalledTimes(1);
      expect(h.sleeps).toEqual([]);
    });
  }

  it("does not retry other 4xx responses", async () => {
    const h = stubFetch([httpResponse(422), httpResponse(204)]);
    const result = await dispatchBrowserWorker({ env: ENV, sleep: h.sleep });
    expect(result.ok).toBe(false);
    expect(result.status).toBe(422);
    expect(h.impl).toHaveBeenCalledTimes(1);
  });
});

describe("dispatchBrowserWorker - bounded retry", () => {
  it("retries 429 once and succeeds on 204", async () => {
    const h = stubFetch([httpResponse(429), httpResponse(204)]);
    const result = await dispatchBrowserWorker({ env: ENV, sleep: h.sleep, retryDelayMs: 1 });
    expect(result).toEqual({ ok: true, status: 204, workflowRunId: null });
    expect(h.impl).toHaveBeenCalledTimes(2);
    expect(h.sleeps).toEqual([1]);
  });

  it("retries 5xx once and succeeds", async () => {
    const h = stubFetch([httpResponse(503), httpResponse(204)]);
    const result = await dispatchBrowserWorker({ env: ENV, sleep: h.sleep, retryDelayMs: 2 });
    expect(result).toEqual({ ok: true, status: 204, workflowRunId: null });
    expect(h.impl).toHaveBeenCalledTimes(2);
    expect(h.sleeps).toEqual([2]);
  });

  it("stops after the bounded number of attempts when 5xx persists", async () => {
    const h = stubFetch([httpResponse(500), httpResponse(500), httpResponse(204)]);
    const result = await dispatchBrowserWorker({ env: ENV, sleep: h.sleep, retryDelayMs: 1 });
    expect(result.ok).toBe(false);
    expect(result.status).toBe(500);
    expect(h.impl).toHaveBeenCalledTimes(2);
    expect(h.sleeps).toEqual([1]);
  });

  it("stops after the bounded number of attempts when 429 persists", async () => {
    const h = stubFetch([httpResponse(429), httpResponse(429)]);
    const result = await dispatchBrowserWorker({ env: ENV, sleep: h.sleep, retryDelayMs: 1 });
    expect(result.ok).toBe(false);
    expect(result.status).toBe(429);
    expect(h.impl).toHaveBeenCalledTimes(2);
  });

  it("never retries more than a small bounded number of attempts even if asked", async () => {
    const h = stubFetch([
      httpResponse(500),
      httpResponse(500),
      httpResponse(500),
      httpResponse(500),
    ]);
    const result = await dispatchBrowserWorker({
      env: ENV,
      sleep: h.sleep,
      retryDelayMs: 0,
      maxAttempts: 999,
    });
    expect(result.ok).toBe(false);
    expect(h.impl).toHaveBeenCalledTimes(3);
  });
});

describe("dispatchBrowserWorker - network failures", () => {
  it("returns a safe error when the network fails on every attempt", async () => {
    const h = stubFetch([new Error("fetch failed"), new Error("fetch failed")]);
    const result = await dispatchBrowserWorker({ env: ENV, sleep: h.sleep, retryDelayMs: 1 });
    expect(result.ok).toBe(false);
    expect(result.status).toBeUndefined();
    expect(result.error).toMatch(/network/i);
    expect(h.impl).toHaveBeenCalledTimes(2);
  });

  it("recovers when a transient network failure is followed by success", async () => {
    const h = stubFetch([new Error("fetch failed"), httpResponse(204)]);
    const result = await dispatchBrowserWorker({ env: ENV, sleep: h.sleep, retryDelayMs: 1 });
    expect(result).toEqual({ ok: true, status: 204, workflowRunId: null });
    expect(h.impl).toHaveBeenCalledTimes(2);
  });
});

describe("dispatchBrowserWorker - secret hygiene", () => {
  it("never leaks the token in any returned error string", async () => {
    const cases: Array<Array<Response | Error>> = [
      [httpResponse(401)],
      [httpResponse(403)],
      [httpResponse(404)],
      [httpResponse(429), httpResponse(429)],
      [httpResponse(500), httpResponse(500)],
      [
        new Error(`request failed for Bearer ${TOKEN}`),
        new Error(`request failed for Bearer ${TOKEN}`),
      ],
    ];
    for (const script of cases) {
      const h = stubFetch(script);
      const result = await dispatchBrowserWorker({ env: ENV, sleep: h.sleep, retryDelayMs: 0 });
      expect(result.ok).toBe(false);
      expect(result.error).not.toContain(TOKEN);
      expect(JSON.stringify(result)).not.toContain(TOKEN);
    }
  });

  it("does not expose the token on success either", async () => {
    const h = stubFetch([httpResponse(204)]);
    const result = await dispatchBrowserWorker({ env: ENV, sleep: h.sleep });
    expect(JSON.stringify(result)).not.toContain(TOKEN);
  });
});

describe("dispatchBrowserWorker - workflow run details", () => {
  it("returns the numeric workflow_run_id from a 201 JSON response", async () => {
    const h = stubFetch([jsonResponse(201, { workflow_run_id: 1234567890, run_url: "https://example.test/r" })]);
    const result = await dispatchBrowserWorker({ env: ENV, sleep: h.sleep });
    expect(result).toEqual({ ok: true, status: 201, workflowRunId: "1234567890" });
    expect(h.impl).toHaveBeenCalledTimes(1);
  });

  it("returns the string workflow_run_id from a 200 JSON response", async () => {
    const h = stubFetch([jsonResponse(200, { workflow_run_id: "987654321" })]);
    const result = await dispatchBrowserWorker({ env: ENV, sleep: h.sleep });
    expect(result).toEqual({ ok: true, status: 200, workflowRunId: "987654321" });
  });

  it("trims whitespace around a numeric run id using the existing sanitizer", async () => {
    const h = stubFetch([jsonResponse(200, { workflow_run_id: "  4242  " })]);
    const result = await dispatchBrowserWorker({ env: ENV, sleep: h.sleep });
    expect(result.workflowRunId).toBe("4242");
  });

  it("does not read a body for 204 and returns a null run id", async () => {
    const json = vi.fn(async () => ({ workflow_run_id: 1 }));
    const h = stubFetch([httpResponse(204, json)]);
    const result = await dispatchBrowserWorker({ env: ENV, sleep: h.sleep });
    expect(result).toEqual({ ok: true, status: 204, workflowRunId: null });
    expect(json).not.toHaveBeenCalled();
  });

  it("returns a null run id when the JSON has no workflow_run_id", async () => {
    const h = stubFetch([jsonResponse(200, { run_url: "https://example.test/r" })]);
    const result = await dispatchBrowserWorker({ env: ENV, sleep: h.sleep });
    expect(result).toEqual({ ok: true, status: 200, workflowRunId: null });
  });

  const malformed: Array<[string, unknown]> = [
    ["letters", "abc"],
    ["exponent notation", "1e3"],
    ["negative", "-1"],
    ["decimal", "1.5"],
    ["21 digits", "123456789012345678901"],
    ["an unsafe integer", 9007199254740993],
    ["a fractional number", 1.5],
    ["an object", { id: 123 }],
    ["null", null],
    ["markup", "<script>1</script>"],
  ];
  it.each(malformed)("returns a null run id for a malformed id (%s)", async (_label, value) => {
    const h = stubFetch([jsonResponse(200, { workflow_run_id: value })]);
    const result = await dispatchBrowserWorker({ env: ENV, sleep: h.sleep });
    expect(result.ok).toBe(true);
    expect(result.workflowRunId).toBeNull();
  });

  it("accepts the dispatch but returns a null run id when the body is not JSON", async () => {
    const h = stubFetch([httpResponse(200, async () => { throw new SyntaxError("bad json"); })]);
    const result = await dispatchBrowserWorker({ env: ENV, sleep: h.sleep });
    expect(result).toEqual({ ok: true, status: 200, workflowRunId: null });
  });

  it("returns only the run id from the successful attempt after a retryable 429", async () => {
    const h = stubFetch([
      jsonResponse(429, { workflow_run_id: 111 }),
      jsonResponse(201, { workflow_run_id: 222 }),
    ]);
    const result = await dispatchBrowserWorker({ env: ENV, sleep: h.sleep, retryDelayMs: 1 });
    expect(result).toEqual({ ok: true, status: 201, workflowRunId: "222" });
    expect(h.impl).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(result)).not.toContain("111");
  });

  it("never echoes a token or extra JSON fields from a successful response", async () => {
    const h = stubFetch([
      jsonResponse(200, { workflow_run_id: "555", message: `Bearer ${TOKEN}`, inputs: { secret: "x" } }),
    ]);
    const result = await dispatchBrowserWorker({ env: ENV, sleep: h.sleep });
    expect(result).toEqual({ ok: true, status: 200, workflowRunId: "555" });
    expect(JSON.stringify(result)).not.toContain(TOKEN);
    expect(JSON.stringify(result)).not.toContain("secret");
    expect(JSON.stringify(result)).not.toContain("Bearer");
  });
});
