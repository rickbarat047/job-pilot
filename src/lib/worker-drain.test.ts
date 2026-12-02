import { describe, it, expect } from "vitest";
import { createOneShotDrainWorker, DRAIN_DEFAULTS } from "../../scripts/browser-worker.mjs";

// The drain is dependency-injected: every test uses a virtual clock (sleep
// advances `now`), a fake fetch, a real AbortController and a fake executor.
// No timers, network, browser, database or credentials are involved.

type Json = Record<string, any>;

interface FakeResponse {
  ok: boolean;
  status: number;
  text: () => Promise<string>;
}

interface FakeRequest {
  url: string;
  path: string;
  method: string;
  body: Json;
  headers: Record<string, string>;
  call: number;
}

type Responder = (req: FakeRequest) => FakeResponse | Promise<FakeResponse>;

function jsonResponse(status: number, body: Json): FakeResponse {
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) };
}

function networkFailure(): never {
  throw new TypeError("fetch failed");
}

function harness(options: {
  token?: string;
  config?: Record<string, any>;
  responder?: Responder;
  executeTask?: (payload: any, ctx: any) => Promise<any>;
  initialAbort?: boolean;
  executionReporter?: any;
} = {}) {
  let time = 1_700_000_000_000;
  const controller = new AbortController();
  const requests: FakeRequest[] = [];
  const sleeps: number[] = [];
  const logs: string[] = [];
  const executorCalls: any[] = [];
  let call = 0;
  const token = options.token ?? "test-worker-token";
  const baseUrl = "https://app.example.test";

  const defaultResponder: Responder = (req) => {
    if (req.path === "/api/automation/worker") return jsonResponse(200, { ok: true });
    if (req.path.endsWith("/claim")) return jsonResponse(200, { task: null });
    if (req.path.endsWith("/result")) return jsonResponse(200, { ok: true });
    return jsonResponse(200, {});
  };
  const responder = options.responder ?? defaultResponder;

  const fetchImpl = async (url: string, init: any): Promise<FakeResponse> => {
    let body: Json = {};
    try {
      body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    } catch {
      body = { raw: String(init?.body) };
    }
    const req: FakeRequest = {
      url,
      path: new URL(url).pathname,
      method: init?.method ?? "GET",
      body,
      headers: init?.headers ?? {},
      call: ++call,
    };
    requests.push(req);
    return await responder(req);
  };

  const sleep = async (ms: number) => {
    sleeps.push(ms);
    time += ms;
  };
  const log = (level: string, message: string) => {
    logs.push(`${level}: ${message}`);
  };

  const worker = createOneShotDrainWorker({
    config: {
      baseUrl,
      token,
      drainIdleMs: 1_000,
      maxRuntimeMs: 600_000,
      idlePollMs: 250,
      heartbeatIntervalMs: 5_000,
      ...(options.config ?? {}),
    },
    deps: {
      baseUrl,
      token,
      fetch: fetchImpl,
      sleep,
      now: () => time,
      signal: controller.signal,
      log,
      executeTask: options.executeTask ?? (async (payload: any) => {
        executorCalls.push(payload);
        return { status: "manual_required", message: "test task not submitted" };
      }),
      executionReporter: options.executionReporter,
    },
  });

  if (options.initialAbort) controller.abort();

  return {
    worker,
    controller,
    requests,
    sleeps,
    logs,
    executorCalls,
    token,
    now: () => time,
    callCount: () => call,
  };
}

const heartbeats = (requests: FakeRequest[]) => requests.filter((r) => r.path === "/api/automation/worker");
const online = (requests: FakeRequest[]) => heartbeats(requests).filter((r) => r.body.status === "online");
const offline = (requests: FakeRequest[]) => heartbeats(requests).filter((r) => r.body.status === "offline");
const claims = (requests: FakeRequest[]) => requests.filter((r) => r.path.endsWith("/claim"));
const results = (requests: FakeRequest[]) => requests.filter((r) => r.path.endsWith("/result"));

describe("browser worker - bounded drain defaults", () => {
  it("defaults the idle window to 35s and the hard cap to 8 minutes", () => {
    expect(DRAIN_DEFAULTS.drainIdleMs).toBe(35_000);
    expect(DRAIN_DEFAULTS.maxRuntimeMs).toBe(8 * 60 * 1000);
  });
});

describe("browser worker drain - startup and idle exit", () => {
  it("sends a startup online heartbeat before the first claim", async () => {
    const h = harness();

    await h.worker.run();

    expect(h.requests[0].path).toBe("/api/automation/worker");
    expect(h.requests[0].body.status).toBe("online");
    expect(h.requests[0].body.meta.processing).toBe(false);
  });

  it("waits in short bounded polls and exits cleanly after the idle window", async () => {
    const h = harness();

    const summary = await h.worker.run();

    // drainIdleMs=1000 with idlePollMs=250 => four bounded idle waits.
    expect(h.sleeps.filter((ms) => ms <= 250)).toHaveLength(4);
    expect(claims(h.requests).length).toBeGreaterThanOrEqual(4);
    expect(h.executorCalls).toHaveLength(0);
    expect(results(h.requests)).toHaveLength(0);
    expect(summary.exitCode).toBe(0);
  });

  it("posts exactly one offline heartbeat on a normal bounded exit, as the last request", async () => {
    const h = harness();

    const summary = await h.worker.run();

    const offlinePosts = offline(h.requests);
    expect(offlinePosts).toHaveLength(1);
    expect(h.requests[h.requests.length - 1]).toBe(offlinePosts[0]);
    expect(summary.state.offlinePosted).toBe(true);
    expect(summary.exitCode).toBe(0);
  });
});

describe("browser worker drain - multi-task drain", () => {
  it("processes several queued tasks sequentially, reporting each truthfully", async () => {
    let claimCall = 0;
    const processed: string[] = [];
    const h = harness({
      responder: (req) => {
        if (req.path.endsWith("/claim")) {
          claimCall += 1;
          if (claimCall === 1) return jsonResponse(200, { task: { id: "task-1" }, job: { title: "Role A" } });
          if (claimCall === 2) return jsonResponse(200, { task: { id: "task-2" }, job: { title: "Role B" } });
          return jsonResponse(200, { task: null });
        }
        return jsonResponse(200, { ok: true });
      },
      executeTask: async (payload: any) => {
        processed.push(payload.task.id);
        return { status: "manual_required", message: `prepared ${payload.task.id}` };
      },
    });

    const summary = await h.worker.run();

    expect(processed).toEqual(["task-1", "task-2"]);
    expect(results(h.requests)).toHaveLength(2);
    expect(results(h.requests).map((r) => r.path)).toEqual([
      "/api/automation/worker/tasks/task-1/result",
      "/api/automation/worker/tasks/task-2/result",
    ]);
    expect(results(h.requests).every((r) => r.body.status === "manual_required")).toBe(true);
    expect(offline(h.requests)).toHaveLength(1);
    expect(summary.exitCode).toBe(0);
  });

  it("keeps the lease fresh with processing:true while a task is in flight", async () => {
    const h = harness({
      responder: (req) => {
        if (req.path.endsWith("/claim")) return jsonResponse(200, { task: { id: "task-7" } });
        return jsonResponse(200, { ok: true });
      },
      executeTask: async () => ({ status: "manual_required", message: "prepared" }),
    });

    await h.worker.run();

    expect(online(h.requests).some((r) => r.body.meta?.processing === true && r.body.meta?.taskId === "task-7")).toBe(true);
    expect(results(h.requests)[0].body.status).toBe("manual_required");
  });
});

describe("browser worker drain - duplicate protection", () => {
  it("never executes or reports the same task id twice", async () => {
    let claimCall = 0;
    const h = harness({
      responder: (req) => {
        if (req.path.endsWith("/claim")) {
          claimCall += 1;
          if (claimCall <= 2) return jsonResponse(200, { task: { id: "task-duplicate" } });
          return jsonResponse(200, { task: null });
        }
        return jsonResponse(200, { ok: true });
      },
    });

    const summary = await h.worker.run();

    expect(h.executorCalls).toHaveLength(1);
    expect(results(h.requests)).toHaveLength(1);
    expect(h.logs.join(" ")).toMatch(/duplicate/i);
    expect(summary.exitCode).toBe(0);
  });
});

describe("browser worker drain - hard runtime cap", () => {
  it("stops claiming and shuts down gracefully at MAX_RUNTIME_MS", async () => {
    const h = harness({
      config: { maxRuntimeMs: 1_000, drainIdleMs: 600_000, idlePollMs: 250 },
      responder: (req) => {
        if (req.path.endsWith("/claim")) return jsonResponse(200, { task: null });
        return jsonResponse(200, { ok: true });
      },
    });

    const summary = await h.worker.run();

    expect(claims(h.requests).length).toBeLessThan(10);
    expect(offline(h.requests)).toHaveLength(1);
    expect(h.logs.join(" ")).toMatch(/max-runtime|maximum runtime/i);
    expect(summary.exitCode).toBe(0);
  });
});

describe("browser worker drain - graceful shutdown", () => {
  it("stops claiming on SIGTERM and posts offline exactly once", async () => {
    let stop: (() => void) | undefined;
    let claimCall = 0;
    const h = harness({
      config: { drainIdleMs: 600_000 },
      responder: (req) => {
        if (req.path.endsWith("/claim")) {
          claimCall += 1;
          if (claimCall === 2) stop?.();
          return jsonResponse(200, { task: null });
        }
        return jsonResponse(200, { ok: true });
      },
    });
    stop = () => h.controller.abort();

    const summary = await h.worker.run();

    expect(claimCall).toBe(2);
    expect(offline(h.requests)).toHaveLength(1);
    expect(results(h.requests)).toHaveLength(0);
    expect(summary.exitCode).toBe(0);
  });

  it("downgrades an interrupted applied result to manual_required and still reports it", async () => {
    let stop: (() => void) | undefined;
    const h = harness({
      config: { drainIdleMs: 600_000 },
      responder: (req) => {
        if (req.path.endsWith("/claim")) return jsonResponse(200, { task: { id: "task-9" } });
        return jsonResponse(200, { ok: true });
      },
      executeTask: async () => {
        stop?.();
        return { status: "applied", confirmation: "Thank you, application received", message: "submitted" };
      },
    });
    stop = () => h.controller.abort();

    const summary = await h.worker.run();

    expect(results(h.requests)).toHaveLength(1);
    expect(results(h.requests)[0].body.status).toBe("manual_required");
    expect(results(h.requests)[0].body.status).not.toBe("applied");
    expect(offline(h.requests)).toHaveLength(1);
    expect(summary.exitCode).toBe(0);
  });

  it("exits non-zero when a result post genuinely fails", async () => {
    const h = harness({
      responder: (req) => {
        if (req.path.endsWith("/result")) return networkFailure();
        if (req.path.endsWith("/claim")) return jsonResponse(200, { task: { id: "task-13" } });
        return jsonResponse(200, { ok: true });
      },
    });

    const summary = await h.worker.run();

    expect(h.logs.join(" ")).toMatch(/result report failed/i);
    expect(offline(h.requests)).toHaveLength(1);
    expect(summary.exitCode).toBe(1);
  });
});

describe("browser worker drain - result truthfulness", () => {
  it("never reports applied without explicit employer confirmation", async () => {
    const h = harness({
      responder: (req) => {
        if (req.path.endsWith("/claim")) return jsonResponse(200, { task: { id: "task-uncertain" } });
        return jsonResponse(200, { ok: true });
      },
      executeTask: async () => ({ status: "applied", message: "assumed success" }),
    });

    const summary = await h.worker.run();

    expect(results(h.requests)[0].body.status).toBe("manual_required");
    expect(summary.exitCode).toBe(0);
  });

  it("maps a per-task execution error to a failed result with a failing exit", async () => {
    const h = harness({
      responder: (req) => {
        if (req.path.endsWith("/claim")) return jsonResponse(200, { task: { id: "task-timeout" } });
        return jsonResponse(200, { ok: true });
      },
      executeTask: async () => {
        throw new Error("browser timeout after 120000ms");
      },
    });

    const summary = await h.worker.run();

    expect(results(h.requests)[0].body.status).toBe("failed");
    expect(results(h.requests)[0].body.message).toMatch(/timeout/i);
    expect(offline(h.requests)).toHaveLength(1);
    expect(summary.exitCode).toBe(1);
  });
});

describe("browser worker drain - header-only credential safety", () => {
  it("sends the token only in a header, never in a body or a log", async () => {
    const secret = "s3cr3t-worker-token-xyz";
    const h = harness({
      token: secret,
      responder: (req) => {
        if (req.path.endsWith("/claim")) {
          return jsonResponse(500, { error: `upstream refused credential ${secret}` });
        }
        return jsonResponse(200, { ok: true });
      },
    });

    await h.worker.run();

    expect(h.requests.every((r) => !JSON.stringify(r.body).includes(secret))).toBe(true);
    expect(h.requests.every((r) => r.headers["x-worker-token"] === secret)).toBe(true);
    expect(h.logs.join(" ")).not.toContain(secret);
  });
});

// ---------- Execution metadata reporting ----------
// The drain reports a start record before any claim and a completion record at
// shutdown. Reporting is best-effort: it never changes processing or the exit
// code, and it never invents work that did not happen.

function fakeExecutionReporter(overrides: {
  start?: (meta: any) => Promise<void>;
  complete?: (meta: any) => Promise<void>;
} = {}) {
  const calls: Array<{ phase: "start" | "complete"; meta: any }> = [];
  return {
    calls,
    async start(meta: any) {
      calls.push({ phase: "start", meta });
      if (overrides.start) await overrides.start(meta);
    },
    async complete(meta: any) {
      calls.push({ phase: "complete", meta });
      if (overrides.complete) await overrides.complete(meta);
    },
  };
}

describe("browser worker drain - execution reporting", () => {
  it("reports start before the first claim and completion with true counters", async () => {
    let claimCall = 0;
    const reporter = fakeExecutionReporter();
    const h = harness({
      executionReporter: reporter,
      responder: (req) => {
        if (req.path.endsWith("/claim")) {
          claimCall += 1;
          if (claimCall === 1) return jsonResponse(200, { task: { id: "task-1" } });
          return jsonResponse(200, { task: null });
        }
        return jsonResponse(200, { ok: true });
      },
      executeTask: async () => ({ status: "manual_required", message: "prepared" }),
    });

    const summary = await h.worker.run();

    expect(reporter.calls[0].phase).toBe("start");
    expect(h.requests[0].path).toBe("/api/automation/worker");
    // start() receives the numeric start time (the reporter converts to ISO).
    expect(typeof reporter.calls[0].meta).toBe("number");
    expect(reporter.calls[0].meta).toBeGreaterThan(0);

    const complete = reporter.calls.find((c) => c.phase === "complete");
    expect(complete).toBeDefined();
    expect(complete!.meta).toMatchObject({
      executionStatus: "completed",
      tasksProcessed: 1,
      tasksSucceeded: 1,
      tasksFailed: 0,
      errorCategory: "none",
    });
    expect(typeof complete!.meta.completedAt).toBe("number");
    expect(summary.exitCode).toBe(0);
  });

  it("reports a clean idle exit with zero counters", async () => {
    const reporter = fakeExecutionReporter();
    const h = harness({ executionReporter: reporter });

    await h.worker.run();

    const complete = reporter.calls.find((c) => c.phase === "complete")!;
    expect(complete.meta).toMatchObject({
      executionStatus: "completed",
      tasksProcessed: 0,
      tasksSucceeded: 0,
      tasksFailed: 0,
    });
  });

  it("reports a clean max-runtime exit with zero counters", async () => {
    const reporter = fakeExecutionReporter();
    const h = harness({
      executionReporter: reporter,
      config: { maxRuntimeMs: 1_000, drainIdleMs: 600_000, idlePollMs: 250 },
      responder: (req) => {
        if (req.path.endsWith("/claim")) return jsonResponse(200, { task: null });
        return jsonResponse(200, { ok: true });
      },
    });

    const summary = await h.worker.run();

    const complete = reporter.calls.find((c) => c.phase === "complete")!;
    expect(complete.meta.executionStatus).toBe("completed");
    expect(complete.meta.tasksProcessed).toBe(0);
    expect(summary.exitCode).toBe(0);
  });

  it("never false-processes on a fatal setup failure: zero counters and failed status", async () => {
    const reporter = fakeExecutionReporter();
    const h = harness({
      executionReporter: reporter,
      responder: (req) => {
        if (req.path === "/api/automation/worker") {
          return jsonResponse(401, { error: "Invalid worker token." });
        }
        return jsonResponse(200, {});
      },
    });

    const summary = await h.worker.run();

    expect(claims(h.requests)).toHaveLength(0);
    expect(results(h.requests)).toHaveLength(0);
    expect(h.executorCalls).toHaveLength(0);
    const complete = reporter.calls.find((c) => c.phase === "complete")!;
    expect(complete.meta).toMatchObject({
      executionStatus: "failed",
      tasksProcessed: 0,
      tasksSucceeded: 0,
      tasksFailed: 0,
      errorCategory: "auth",
    });
    expect(summary.exitCode).toBe(1);
  });

  it("never false-processes when the claim fails: zero counters and sanitized category", async () => {
    const reporter = fakeExecutionReporter();
    const h = harness({
      executionReporter: reporter,
      responder: (req) => {
        if (req.path.endsWith("/claim")) return jsonResponse(500, { error: "boom" });
        return jsonResponse(200, { ok: true });
      },
    });

    const summary = await h.worker.run();

    expect(h.executorCalls).toHaveLength(0);
    expect(results(h.requests)).toHaveLength(0);
    const complete = reporter.calls.find((c) => c.phase === "complete")!;
    expect(complete.meta).toMatchObject({
      executionStatus: "failed",
      tasksProcessed: 0,
      errorCategory: "http_5xx",
    });
    expect(summary.exitCode).toBe(1);
  });

  it("records failed task counters and a sanitized error category", async () => {
    const reporter = fakeExecutionReporter();
    const h = harness({
      executionReporter: reporter,
      responder: (req) => {
        if (req.path.endsWith("/claim")) return jsonResponse(200, { task: { id: "task-fail" } });
        return jsonResponse(200, { ok: true });
      },
      executeTask: async () => {
        throw new Error("browser timeout after 120000ms");
      },
    });

    const summary = await h.worker.run();

    const complete = reporter.calls.find((c) => c.phase === "complete")!;
    expect(complete.meta).toMatchObject({
      executionStatus: "failed",
      tasksProcessed: 1,
      tasksSucceeded: 0,
      tasksFailed: 1,
      errorCategory: "timeout",
    });
    expect(summary.exitCode).toBe(1);
  });

  it("treats reporting failures as safe: no change to processing or exit code", async () => {
    let claimCall = 0;
    const reporter = fakeExecutionReporter({
      start: async () => {
        throw new Error("reporting endpoint down with token t");
      },
      complete: async () => {
        throw new Error("reporting endpoint down with token t");
      },
    });
    const h = harness({
      executionReporter: reporter,
      responder: (req) => {
        if (req.path.endsWith("/claim")) {
          claimCall += 1;
          if (claimCall === 1) return jsonResponse(200, { task: { id: "task-1" } });
          return jsonResponse(200, { task: null });
        }
        return jsonResponse(200, { ok: true });
      },
    });

    const summary = await h.worker.run();

    expect(h.executorCalls).toHaveLength(1);
    expect(results(h.requests)).toHaveLength(1);
    expect(offline(h.requests)).toHaveLength(1);
    expect(reporter.calls).toHaveLength(2);
    expect(summary.exitCode).toBe(0);
  });
});
