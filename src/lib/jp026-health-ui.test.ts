import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  WORKER_STATES,
  workerStateBadgeVariant,
  workerStateLabel,
  type WorkerState,
} from "./worker-state";

const NOW = Date.parse("2026-11-28T12:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();

const mocks = vi.hoisted(() => ({
  snapshot: vi.fn(),
  configured: vi.fn(),
  dbAll: vi.fn(),
}));

vi.mock("@/lib/automation", () => ({ workerStatusSnapshot: mocks.snapshot }));
vi.mock("@/lib/worker-dispatch", () => ({ isWorkerDispatchConfigured: mocks.configured }));
vi.mock("@/lib/db", () => ({ all: mocks.dbAll }));

import { GET as workerGET } from "../app/api/automation/worker/route";

describe("unified worker state UI mapping", () => {
  it("gives every unified state a distinct, human-readable label", () => {
    const labels = WORKER_STATES.map((state) => workerStateLabel(state));
    expect(new Set(labels).size).toBe(WORKER_STATES.length);
    for (const label of labels) expect(label.length).toBeGreaterThan(2);
    expect(workerStateLabel("dispatch_failed")).toBe("Dispatch failed");
    expect(workerStateLabel("idle")).not.toBe("Online");
  });

  it("maps failure states away from success badges and active states to success", () => {
    expect(workerStateBadgeVariant("running")).toBe("success");
    expect(workerStateBadgeVariant("processing")).toBe("success");
    expect(workerStateBadgeVariant("dispatch_failed")).toBe("destructive");
    expect(workerStateBadgeVariant("execution_failed")).toBe("destructive");
    expect(workerStateBadgeVariant("stale")).not.toBe("success");
    expect(workerStateBadgeVariant("not_configured")).not.toBe("success");
  });

  it("falls back safely for unknown states instead of hiding a failure", () => {
    expect(workerStateLabel("future_state")).toBe("Unknown");
    expect(workerStateBadgeVariant("future_state")).toBe("secondary");
  });

  it("maps outbox_unavailable to a destructive badge and a label distinct from idle", () => {
    expect(WORKER_STATES).toContain("outbox_unavailable");
    expect(workerStateLabel("outbox_unavailable")).not.toBe(workerStateLabel("idle"));
    expect(workerStateBadgeVariant("outbox_unavailable")).toBe("destructive");
    expect(workerStateBadgeVariant("idle")).not.toBe("destructive");
  });

  it("settings page explicitly treats outbox_unavailable as a visible failure", () => {
    const source = readFileSync(
      path.resolve(process.cwd(), "src/app/(app)/settings/page.tsx"),
      "utf8",
    );
    expect(source).toContain('workerState === "outbox_unavailable"');
    expect(source).toContain('font-medium text-destructive">The dispatch outbox could not be read');
  });

  it("settings page renders the unified badge and diagnostics, not just online", () => {
    const source = readFileSync(
      path.resolve(process.cwd(), "src/app/(app)/settings/page.tsx"),
      "utf8",
    );
    expect(source).toContain("workerStateLabel");
    expect(source).toContain("workerStateBadgeVariant");
    expect(source).toContain("consecutiveDispatchFailures");
    expect(source).not.toMatch(/workerOnline \? "Online" : "Offline"/);
  });
});

describe("worker route GET unified state", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.snapshot.mockResolvedValue({
      status: "offline",
      lastHeartbeat: null,
      meta: {},
      online: false,
      recentlySeen: false,
      processing: false,
      leaseExpiresAt: null,
    });
    mocks.configured.mockReturnValue(true);
    mocks.dbAll.mockResolvedValue([]);
  });

  it("returns the derived state plus the raw heartbeat diagnostics", async () => {
    mocks.snapshot.mockResolvedValue({
      status: "online",
      lastHeartbeat: iso(NOW - 5_000),
      meta: { source: "playwright" },
      online: true,
      recentlySeen: true,
      processing: false,
      leaseExpiresAt: iso(NOW + 60_000),
    });
    const body = await (await workerGET()).json();
    expect(body.workerState).toBe("running");
    expect(body.workerStateHealthy).toBe(true);
    expect(body.status).toBe("online");
    expect(body.online).toBe(true);
    expect(body.recentlySeen).toBe(true);
    expect(body.leaseExpiresAt).toBe(iso(NOW + 60_000));
    expect(body.workerDiagnostics.online).toBe(true);
    expect(body.consecutiveDispatchFailures).toBe(0);
  });

  it("surfaces dispatch_failed from outbox rows instead of reporting idle", async () => {
    mocks.dbAll.mockResolvedValue([
      {
        state: "failed",
        attempts: 2,
        error_category: "network",
        last_attempt_at: iso(NOW - 60_000),
        created_at: iso(NOW - 120_000),
      },
    ]);
    const body = await (await workerGET()).json();
    expect(body.workerState).toBe("dispatch_failed");
    expect(body.workerStateHealthy).toBe(false);
    expect(body.consecutiveDispatchFailures).toBe(1);
  });

  it("keeps a readable but empty outbox idle and healthy", async () => {
    mocks.dbAll.mockResolvedValue([]);
    const body = await (await workerGET()).json();
    expect(body.workerState).toBe("idle");
    expect(body.workerStateHealthy).toBe(true);
  });

  it("reports outbox_unavailable when the outbox read is not readable", async () => {
    mocks.dbAll.mockResolvedValue(null);
    const body = await (await workerGET()).json();
    expect(body.workerState).toBe("outbox_unavailable");
    expect(body.workerStateHealthy).toBe(false);
  });

  it("reports outbox_unavailable instead of idle when the outbox read fails", async () => {
    const sql = 'SELECT state FROM worker_dispatch_outbox WHERE state = \'failed\'';
    const connection = "postgresql://app:supersecret@db.internal:5432/jobpilot";
    mocks.dbAll.mockRejectedValue(new Error(`${sql} failed with ${connection}`));
    const body = await (await workerGET()).json();
    expect(body.workerState).toBe("outbox_unavailable");
    expect(body.workerStateHealthy).toBe(false);
    const text = JSON.stringify(body);
    expect(text).not.toContain(sql);
    expect(text).not.toContain("supersecret");
    expect(text).not.toContain("postgresql://");
  });

  it("does not expose token-like outbox values in the response", async () => {
    const secret = "ghp_secrettoken999999";
    mocks.dbAll.mockResolvedValue([
      { state: "failed", error_category: secret, workflow_run_id: secret },
    ]);
    const text = JSON.stringify(await (await workerGET()).json());
    expect(text).not.toContain(secret);
  });

  it("reports not_configured when the dispatch token is absent", async () => {
    mocks.configured.mockReturnValue(false);
    const body = await (await workerGET()).json();
    expect(body.workerState).toBe("not_configured");
    expect(body.workerStateHealthy).toBe(false);
  });
});

// Keep the union type referenced so the mapping test guards future additions.
const _allStates: readonly WorkerState[] = WORKER_STATES;
void _allStates;
