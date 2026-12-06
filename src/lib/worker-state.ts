/**
 * JP-026: one pure, shared derivation of the browser-worker state.
 *
 * The function below performs no I/O, reads no environment variables and
 * accepts only already-sanitized inputs. It is safe to import from both server
 * routes and client components. Callers own the additive DB reads and pass the
 * resulting rows in; this module never sees a dispatch token or credential.
 */

export const WORKER_STATES = [
  "not_configured",
  "idle",
  "dispatching",
  "dispatched",
  "running",
  "processing",
  "dispatch_failed",
  "execution_failed",
  "stale",
  "outbox_unavailable",
] as const;

export type WorkerState = (typeof WORKER_STATES)[number];

/** A queued dispatch older than this is treated as stale, not merely idle. */
export const STALE_QUEUE_MS = 30 * 60 * 1000;

/** Dispatch outbox states already agreed with the outbox/dispatch agent. */
export type OutboxState = "pending" | "leased" | "accepted" | "failed" | (string & {});

export interface OutboxRow {
  state: OutboxState;
  attempts?: number | null;
  lastAttemptAt?: string | null;
  nextRetryAt?: string | null;
  errorCategory?: string | null;
  workflowRunId?: string | null;
  executionStatus?: string | null;
  tasksProcessed?: number | null;
  tasksSucceeded?: number | null;
  tasksFailed?: number | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

/** The heartbeat fields we consume; compatible with automation's snapshot. */
export interface HeartbeatLike {
  status?: string | null;
  lastHeartbeat?: string | null;
  online?: boolean;
  recentlySeen?: boolean;
  processing?: boolean;
  leaseExpiresAt?: string | null;
}

export interface WorkerStateInput {
  /** True only when a non-empty dispatch token is configured server-side. */
  dispatchConfigured: boolean;
  /**
   * Latest outbox rows, newest first. An empty array means the read succeeded
   * and the outbox is empty; null means the read failed or is not readable.
   */
  outbox?: OutboxRow[] | null;
  /** Explicit signal that the outbox read failed; never set from idle rows. */
  outboxUnavailable?: boolean;
  /** Heartbeat snapshot, or null when the probe failed / never ran. */
  heartbeat?: HeartbeatLike | null;
  /** Optional externally-derived oldest queued task timestamp. */
  oldestQueuedTaskAt?: string | null;
  /** Injectable clock so tests are deterministic. Defaults to Date.now(). */
  nowMs?: number;
}

export interface WorkerDiagnostics {
  status: string;
  lastHeartbeat: string | null;
  online: boolean;
  recentlySeen: boolean;
  processing: boolean;
  leaseExpiresAt: string | null;
}

export interface WorkerStateReport {
  state: WorkerState;
  /** True when this state must not degrade overall health. */
  healthy: boolean;
  /** Fixed, secret-free explanation; safe to log or return in JSON. */
  reason: string;
  lastDispatchAt: string | null;
  lastExecutionAt: string | null;
  oldestQueuedTaskAgeMs: number | null;
  consecutiveDispatchFailures: number;
  consecutiveExecutionFailures: number;
  workerDiagnostics: WorkerDiagnostics | null;
}

const HEALTHY_STATES = new Set<WorkerState>([
  "idle",
  "dispatching",
  "dispatched",
  "running",
  "processing",
]);

const REASONS: Record<WorkerState, string> = {
  not_configured: "Worker dispatch is not configured.",
  idle: "Dispatch is configured; the worker is idle with no pending work.",
  dispatching: "A worker dispatch is queued.",
  dispatched: "A worker dispatch was accepted; awaiting a fresh heartbeat.",
  running: "The worker heartbeat is fresh and active.",
  processing: "The worker is actively processing a batch.",
  dispatch_failed: "Recent worker dispatch attempts failed.",
  execution_failed: "The worker execution reported a failure.",
  stale: "Worker work is stale: an expired claimed lease or an old queued dispatch.",
  outbox_unavailable: "The dispatch outbox could not be read; worker status is unavailable.",
};

const EXECUTION_FAILURE_STATUSES = new Set([
  "failed",
  "failure",
  "error",
  "cancelled",
  "canceled",
  "timed_out",
  "timeout",
  "aborted",
]);
const EXECUTION_CATEGORY = /exec|worker|run|task|claim|lease|job/i;

function isExecutionFailure(row: OutboxRow): boolean {
  const status = typeof row.executionStatus === "string" ? row.executionStatus.toLowerCase() : "";
  const category = typeof row.errorCategory === "string" ? row.errorCategory : "";
  return EXECUTION_FAILURE_STATUSES.has(status) || EXECUTION_CATEGORY.test(category);
}

/** Classify a row's leading failure, or null when it is not a failure record. */
function failureKind(row: OutboxRow): "dispatch" | "execution" | null {
  const failedState = row.state === "failed";
  const failedExecution = isExecutionFailure(row);
  if (!failedState && !failedExecution) return null;
  return failedExecution ? "execution" : "dispatch";
}

function parseMs(value: string | null | undefined): number | null {
  if (typeof value !== "string" || !value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function maxIso(values: (string | null | undefined)[]): string | null {
  let best: string | null = null;
  let bestMs = Number.NEGATIVE_INFINITY;
  for (const value of values) {
    const ms = parseMs(value);
    if (ms !== null && ms > bestMs) {
      bestMs = ms;
      best = value ?? null;
    }
  }
  return best;
}

function ageMs(value: string | null | undefined, nowMs: number): number | null {
  const ms = parseMs(value);
  return ms === null ? null : Math.max(0, nowMs - ms);
}

function pick(raw: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) {
    const value = raw[key];
    if (value !== undefined && value !== null) return value;
  }
  return null;
}

function toIso(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value) return value;
  return null;
}

function toNumber(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Normalize a raw DB row into the pure outbox shape. Only allowlisted columns
 * are copied, so a token or any other unexpected column can never reach the
 * derived report or an API response.
 */
export function outboxRowFromDb(raw: Record<string, unknown>): OutboxRow {
  return {
    state: String(pick(raw, "state", "dispatch_state") ?? "pending"),
    attempts: toNumber(pick(raw, "attempts")),
    lastAttemptAt: toIso(pick(raw, "last_attempt_at", "lastAttemptAt")),
    nextRetryAt: toIso(pick(raw, "next_retry_at", "nextRetryAt")),
    errorCategory: toIso(pick(raw, "error_category", "errorCategory")),
    workflowRunId: toIso(pick(raw, "workflow_run_id", "workflowRunId")),
    executionStatus: toIso(pick(raw, "execution_status", "executionStatus")),
    tasksProcessed: toNumber(pick(raw, "tasks_processed", "tasksProcessed")),
    tasksSucceeded: toNumber(pick(raw, "tasks_succeeded", "tasksSucceeded")),
    tasksFailed: toNumber(pick(raw, "tasks_failed", "tasksFailed")),
    createdAt: toIso(pick(raw, "created_at", "createdAt")),
    updatedAt: toIso(pick(raw, "updated_at", "updatedAt")),
  };
}

/**
 * Derive the unified worker state from dispatch configuration, outbox rows
 * and a heartbeat snapshot. Pure: identical inputs always produce identical
 * output, and no input string is ever echoed into the returned reason.
 */
export function deriveWorkerState(input: WorkerStateInput): WorkerStateReport {
  const nowMs = Number.isFinite(input.nowMs) ? (input.nowMs as number) : Date.now();
  const outboxUnavailable = input.outboxUnavailable === true || input.outbox === null;
  const rows = Array.isArray(input.outbox) ? input.outbox : [];
  const heartbeat = input.heartbeat ?? null;
  const latest = rows[0] ?? null;

  const workerDiagnostics: WorkerDiagnostics | null = heartbeat
    ? {
        status: heartbeat.status ?? "offline",
        lastHeartbeat: heartbeat.lastHeartbeat ?? null,
        online: heartbeat.online === true,
        recentlySeen: heartbeat.recentlySeen === true,
        processing: heartbeat.processing === true,
        leaseExpiresAt: heartbeat.leaseExpiresAt ?? null,
      }
    : null;

  const lastDispatchAt = maxIso(rows.map((r) => r.lastAttemptAt));
  // Execution reporters update `updated_at` rather than the dispatch attempt
  // timestamp, so accept either as the most recent execution signal.
  const lastExecutionAt = maxIso(
    rows
      .filter((r) => Boolean(r.executionStatus))
      .flatMap((r) => [r.lastAttemptAt, r.updatedAt]),
  );

  const queuedTimes = rows
    .filter((r) => r.state === "pending")
    .map((r) => r.createdAt)
    .filter((v): v is string => typeof v === "string" && v.length > 0);
  const oldestQueuedIso =
    input.oldestQueuedTaskAt ??
    (queuedTimes.length
      ? queuedTimes.reduce((a, b) => ((parseMs(a) ?? Infinity) <= (parseMs(b) ?? Infinity) ? a : b))
      : null);
  const oldestQueuedTaskAgeMs = ageMs(oldestQueuedIso, nowMs);

  let consecutiveDispatchFailures = 0;
  for (const row of rows) {
    if (failureKind(row) !== "dispatch") break;
    consecutiveDispatchFailures += 1;
  }
  let consecutiveExecutionFailures = 0;
  for (const row of rows) {
    if (failureKind(row) !== "execution") break;
    consecutiveExecutionFailures += 1;
  }

  const leaseExpired = workerDiagnostics
    ? (() => {
        const leaseMs = parseMs(workerDiagnostics.leaseExpiresAt);
        return (
          (leaseMs !== null && leaseMs <= nowMs) ||
          (workerDiagnostics.status === "online" && !workerDiagnostics.online)
        );
      })()
    : false;

  // "leased" means a runner actually claimed the task; an expired lease with
  // such a claim is crash evidence. "accepted" only means GitHub took the
  // signal, so it stays "dispatched" until a claim or heartbeat appears.
  const claimed = latest?.state === "leased" || latest?.state === "accepted";
  const workerClaim = latest?.state === "leased";
  const claimedAgeMs = workerClaim ? ageMs(latest?.lastAttemptAt ?? latest?.createdAt, nowMs) : null;
  const staleClaim = workerClaim && leaseExpired && claimedAgeMs !== null && claimedAgeMs > 0;
  const staleQueued = oldestQueuedTaskAgeMs !== null && oldestQueuedTaskAgeMs > STALE_QUEUE_MS;

  let state: WorkerState;
  if (outboxUnavailable) {
    // An unreadable outbox is a real failure, not an idle worker. It wins over
    // heartbeat and dispatch signals so neither route can report a false idle.
    state = "outbox_unavailable";
  } else if (!input.dispatchConfigured) {
    state = "not_configured";
  } else if (staleClaim || staleQueued) {
    state = "stale";
  } else if (consecutiveExecutionFailures > 0) {
    state = "execution_failed";
  } else if (consecutiveDispatchFailures > 0) {
    state = "dispatch_failed";
  } else if (latest?.state === "pending") {
    state = "dispatching";
  } else if (claimed) {
    // A live heartbeat always wins over a merely accepted dispatch signal.
    if (workerDiagnostics?.processing) state = "processing";
    else if (workerDiagnostics?.online) state = "running";
    else state = "dispatched";
  } else if (workerDiagnostics?.processing) {
    state = "processing";
  } else if (workerDiagnostics?.online) {
    state = "running";
  } else {
    state = "idle";
  }

  return {
    state,
    healthy: HEALTHY_STATES.has(state),
    reason: REASONS[state],
    lastDispatchAt,
    lastExecutionAt,
    oldestQueuedTaskAgeMs,
    consecutiveDispatchFailures,
    consecutiveExecutionFailures,
    workerDiagnostics,
  };
}

/** Human labels for the Settings badge and health UI. */
export const WORKER_STATE_LABELS: Record<WorkerState, string> = {
  not_configured: "Not configured",
  idle: "Idle (ready)",
  dispatching: "Dispatching",
  dispatched: "Dispatched",
  running: "Running",
  processing: "Processing",
  dispatch_failed: "Dispatch failed",
  execution_failed: "Execution failed",
  stale: "Stale — needs attention",
  outbox_unavailable: "Outbox unavailable",
};

export type WorkerBadgeVariant =
  | "default"
  | "secondary"
  | "outline"
  | "success"
  | "warning"
  | "destructive"
  | "accent";

export const WORKER_STATE_BADGE_VARIANTS: Record<WorkerState, WorkerBadgeVariant> = {
  not_configured: "warning",
  idle: "secondary",
  dispatching: "default",
  dispatched: "default",
  running: "success",
  processing: "success",
  dispatch_failed: "destructive",
  execution_failed: "destructive",
  stale: "warning",
  outbox_unavailable: "destructive",
};

export function workerStateLabel(state: string): string {
  return WORKER_STATE_LABELS[state as WorkerState] ?? "Unknown";
}

export function workerStateBadgeVariant(state: string): WorkerBadgeVariant {
  return WORKER_STATE_BADGE_VARIANTS[state as WorkerState] ?? "secondary";
}
