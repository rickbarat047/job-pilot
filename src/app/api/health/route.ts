import { NextResponse } from "next/server";
import { all, get } from "@/lib/db";
import { workerStatusSnapshot, type WorkerStatusSnapshot } from "@/lib/automation";
import { isWorkerDispatchConfigured } from "@/lib/worker-dispatch";
import {
  deriveWorkerState,
  outboxRowFromDb,
  type OutboxRow,
  type WorkerState,
  type WorkerStateReport,
} from "@/lib/worker-state";
import { isAIEnabled } from "@/lib/ai/provider";
import { resolveStorageProvider } from "@/lib/storage";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";

const OUTBOX_QUERY =
  "SELECT state, attempts, last_attempt_at, next_retry_at, error_category, " +
  "workflow_run_id, execution_status, tasks_processed, tasks_succeeded, tasks_failed, created_at, updated_at " +
  "FROM worker_dispatch_outbox ORDER BY created_at DESC LIMIT 25";

/**
 * Additive read only: the outbox table may not exist on older installs.
 * Returns null when the read failed, so callers can distinguish an unreadable
 * outbox from a readable but empty one. Only a generic category is logged.
 */
export async function readRecentOutbox(): Promise<OutboxRow[] | null> {
  try {
    const rows = await all<Record<string, unknown>>(OUTBOX_QUERY);
    if (!Array.isArray(rows)) return null;
    return rows.map(outboxRowFromDb);
  } catch {
    logger.warn?.("Worker outbox read failed", { category: "outbox_unavailable" });
    return null;
  }
}

/**
 * Shared by the health and worker GET routes: one outbox read, one derivation,
 * identical reporting semantics. Never returns raw SQL, errors or credentials.
 */
export async function deriveOutboxAwareWorkerState(input: {
  dispatchConfigured: boolean;
  heartbeat: WorkerStatusSnapshot | null;
}): Promise<WorkerStateReport> {
  const outbox = await readRecentOutbox();
  return deriveWorkerState({
    dispatchConfigured: input.dispatchConfigured,
    heartbeat: input.heartbeat,
    outbox,
    outboxUnavailable: outbox === null,
  });
}

export type HealthStatus = "ok" | "degraded" | "error";
type ComponentStatus = "ok" | "unavailable";

export interface WorkerHealthDiagnostics {
  /** Freshness of the *persistent* worker heartbeat; null when the probe failed. */
  online: boolean;
  lastHeartbeat: string | null;
  processing: boolean;
}

export interface HealthReport {
  status: HealthStatus;
  frontend: ComponentStatus;
  database: ComponentStatus;
  authentication: ComponentStatus;
  storage: ComponentStatus;
  ai: "configured" | "fallback";
  worker: "online" | "offline" | "unavailable";
  workerDispatchConfigured: boolean;
  workerDiagnostics: WorkerHealthDiagnostics | null;
  /** Unified state shared with the worker API and Settings UI. */
  workerState: WorkerState;
  workerStateHealthy: boolean;
  workerStateReason: string;
  lastDispatchAt: string | null;
  lastExecutionAt: string | null;
  oldestQueuedTaskAgeMs: number | null;
  consecutiveDispatchFailures: number;
  consecutiveExecutionFailures: number;
  email: "configured" | "unconfigured";
  timestamp: string;
}

export type HealthComponents = Omit<HealthReport, "status" | "timestamp">;

/**
 * Derive the overall status from the individual probes.
 * A dead database is a hard failure; a degraded worker/AI/storage/auth is
 * reported honestly but does not take the endpoint offline for HTTP-based
 * uptime checks (which treat any 200 as "up"). An idle cloud worker is not
 * degraded while dispatch is configured — the heartbeat is only diagnostic.
 */
export function overallStatus(components: HealthComponents): HealthStatus {
  if (components.database === "unavailable") return "error";
  // A missing/unreadable outbox is a real failure, but never a core DB outage:
  // it degrades health without taking the endpoint offline with a 503.
  if (components.workerState === "outbox_unavailable") return "degraded";
  if (
    components.authentication === "unavailable" ||
    components.storage === "unavailable" ||
    components.ai === "fallback" ||
    components.worker !== "online" ||
    components.email === "unconfigured"
  ) {
    return "degraded";
  }
  return "ok";
}

async function probe(fn: () => unknown | Promise<unknown>): Promise<ComponentStatus> {
  try {
    await fn();
    return "ok";
  } catch {
    return "unavailable";
  }
}

function emailIsConfigured(): boolean {
  return Boolean(
    process.env.RESEND_API_KEY ||
      (process.env.SMTP_HOST && process.env.SMTP_USER),
  );
}

export async function GET() {
  const database = await probe(() => get("SELECT 1 AS ok"));
  const authentication = database === "ok"
    ? await probe(() => get("SELECT token_hash FROM sessions LIMIT 0"))
    : "unavailable";
  const storage = await probe(() => resolveStorageProvider());

  // The heartbeat remains visible for diagnostics, but it is not a gate when
  // the on-demand cloud worker can be started by a dispatch signal.
  let snapshot: WorkerStatusSnapshot | null = null;
  try {
    snapshot = await workerStatusSnapshot();
  } catch {
    snapshot = null;
  }
  const workerDiagnostics: WorkerHealthDiagnostics | null = snapshot
    ? {
        online: snapshot.online,
        lastHeartbeat: snapshot.lastHeartbeat,
        processing: snapshot.processing,
      }
    : null;

  const workerDispatchConfigured = isWorkerDispatchConfigured();
  const derived = await deriveOutboxAwareWorkerState({
    dispatchConfigured: workerDispatchConfigured,
    heartbeat: snapshot,
  });
  // An idle cloud worker with a valid dispatch signal is healthy. Real failures
  // and stale work are reported honestly; a failed probe is "unavailable".
  const worker: HealthReport["worker"] =
    derived.state === "outbox_unavailable" || workerDiagnostics === null
      ? "unavailable"
      : derived.healthy
        ? "online"
        : "offline";

  const components: HealthComponents = {
    frontend: "ok",
    database,
    authentication,
    storage,
    ai: isAIEnabled() ? "configured" : "fallback",
    worker,
    workerDispatchConfigured,
    workerDiagnostics,
    workerState: derived.state,
    workerStateHealthy: derived.healthy,
    workerStateReason: derived.reason,
    lastDispatchAt: derived.lastDispatchAt,
    lastExecutionAt: derived.lastExecutionAt,
    oldestQueuedTaskAgeMs: derived.oldestQueuedTaskAgeMs,
    consecutiveDispatchFailures: derived.consecutiveDispatchFailures,
    consecutiveExecutionFailures: derived.consecutiveExecutionFailures,
    email: emailIsConfigured() ? "configured" : "unconfigured",
  };

  const status = overallStatus(components);
  const report: HealthReport = { status, ...components, timestamp: new Date().toISOString() };

  if (status === "error") {
    logger.error("Health check failed", {
      status, database, authentication, storage, worker, workerDispatchConfigured, workerState: derived.state,
    });
  } else {
    logger.info("Health check completed", {
      status, database, authentication, storage, ai: components.ai, worker, workerDispatchConfigured,
      workerState: derived.state,
      workerHeartbeatOnline: workerDiagnostics?.online ?? null,
    });
  }

  return NextResponse.json(report, { status: status === "error" ? 503 : 200 });
}
