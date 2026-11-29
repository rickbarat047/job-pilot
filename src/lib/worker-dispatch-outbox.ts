/**
 * Durable dispatch outbox for browser-apply tasks.
 *
 * The queue (automation_tasks) remains the source of truth for the work, while
 * this table records whether a worker has been signalled for it. Task + outbox
 * row are inserted in one transaction; the dispatch happens only after commit
 * and its outcome is recorded with a fixed, sanitized category. Raw error text
 * and the dispatch token are never persisted or logged.
 *
 * Server-only. Do not import from client code.
 */
import { all, get, newId, nowIso, run, transaction } from "./db";
import type { DbClient } from "./db";
import { dispatchBrowserWorker } from "./worker-dispatch";
import type { WorkerDispatchResult } from "./worker-dispatch";
import { logger } from "./logger";

export type OutboxState = "pending" | "leased" | "accepted" | "failed";
export type OutboxErrorCategory =
  | "config"
  | "auth"
  | "not_found"
  | "client"
  | "rate_limited"
  | "server"
  | "network"
  | "exhausted";

export interface OutboxRow {
  id: string;
  task_id: string;
  state: OutboxState;
  attempts: number | string;
  next_retry_at: string | null;
  last_attempt_at: string | null;
  error_category: string | null;
  created_at: string | null;
  updated_at: string | null;
  workflow_run_id: string | null;
  execution_status: string | null;
  tasks_processed: number | string | null;
  tasks_succeeded: number | string | null;
  tasks_failed: number | string | null;
}

export interface DispatchOutcome {
  ok: boolean;
  state: OutboxState | "missing";
  errorCategory: OutboxErrorCategory | null;
  attempts: number;
  claimed: boolean;
  skipped?: boolean;
}

export interface OutboxDispatchOptions {
  /** Injectable dispatch, used by tests and by future transport changes. */
  dispatchImpl?: () => Promise<WorkerDispatchResult>;
  /** Injectable clock (ISO string) so retry timing is deterministic in tests. */
  now?: string;
}

export interface RecoveryOptions extends OutboxDispatchOptions {
  batchSize?: number;
}

export interface RecoverySummary {
  scanned: number;
  claimed: number;
  accepted: number;
  failed: number;
  retryable: number;
  orphaned: number;
}

export const MAX_OUTBOX_ATTEMPTS = 5;
export const DEFAULT_OUTBOX_LEASE_MS = 10 * 60 * 1000;
export const MAX_RECOVERY_BATCH = 20;
const MAX_BACKOFF_MS = 10 * 60 * 1000;

/**
 * Number of rows changed by run() on either database provider. A void result
 * only occurs with legacy/injected adapters that do not report row counts.
 */
function rowsAffected(result: unknown): number {
  if (result === undefined || result === null) return 1;
  if (typeof result !== "object") return 0;
  const value = result as { changes?: unknown; rowCount?: unknown };
  if (typeof value.changes === "number") return value.changes;
  if (typeof value.rowCount === "number") return value.rowCount;
  return 1;
}

/** transaction() is the production path; the fallback keeps legacy DB adapters working. */
async function atomic<T>(fn: (db: DbClient) => Promise<T>): Promise<T> {
  let tx: typeof transaction | undefined;
  try {
    tx = transaction;
  } catch {
    // An injected DB surface may not expose transaction() at all.
    tx = undefined;
  }
  if (typeof tx === "function") return tx(fn);
  const client = { run, get, all } as unknown as DbClient;
  return fn(client);
}

function timestampMs(iso: string): number {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

function nextRetryAt(attempts: number, now: string): string {
  const delay = Math.min(MAX_BACKOFF_MS, 30_000 * 2 ** Math.max(0, attempts - 1));
  return new Date(timestampMs(now) + delay).toISOString();
}

/** Only a fixed category is derived from a dispatch result; no text is stored. */
function categorize(result: WorkerDispatchResult | undefined): {
  category: OutboxErrorCategory;
  retryable: boolean;
} {
  if (!result) return { category: "network", retryable: true };
  if (result.ok) return { category: "exhausted", retryable: false };

  const status = result.status;
  if (status === 429) return { category: "rate_limited", retryable: true };
  if (typeof status === "number" && status >= 500) return { category: "server", retryable: true };
  if (status === 401 || status === 403) return { category: "auth", retryable: false };
  if (status === 404) return { category: "not_found", retryable: false };
  if (typeof status === "number") return { category: "client", retryable: false };

  const message = result.error ?? "";
  if (/not configured|override/i.test(message)) return { category: "config", retryable: false };
  // Network loss and timeouts are ambiguous: the request may have reached
  // GitHub. Never treat them as success; retry conservatively.
  return { category: "network", retryable: true };
}

/** Atomically create the queued browser task and its outbox row. */
export async function enqueueBrowserApplyWithOutbox(
  userId: string,
  payload: Record<string, unknown> = {},
  priority = 2,
): Promise<{ taskId: string; outboxId: string }> {
  const taskId = newId("tsk");
  const outboxId = newId("obx");
  const now = nowIso();

  await atomic(async (db) => {
    await db.run(
      `INSERT INTO automation_tasks (id, user_id, type, status, priority, payload, attempts, max_attempts, next_run_at, created_at, updated_at)
       VALUES (?, ?, ?, 'queued', ?, ?, 0, 3, ?, ?, ?)`,
      [taskId, userId, "browser-apply", priority, JSON.stringify(payload), now, now, now],
    );
    // No payload, application, candidate or user data is copied into the outbox.
    await db.run(
      `INSERT INTO worker_dispatch_outbox (id, task_id, state, attempts, created_at, updated_at)
       VALUES (?, ?, ?, 0, ?, ?)`,
      [outboxId, taskId, "pending", now, now],
    );
  });

  return { taskId, outboxId };
}

async function readOutboxRow(outboxId: string): Promise<OutboxRow | undefined> {
  return get<OutboxRow>(
    `SELECT id, task_id, state, attempts, next_retry_at, last_attempt_at, error_category,
            created_at, updated_at, workflow_run_id, execution_status,
            tasks_processed, tasks_succeeded, tasks_failed
     FROM worker_dispatch_outbox WHERE id=?`,
    [outboxId],
  );
}

/** Conditional claim: only one caller can move a due pending row to leased. */
async function claimOutboxRow(outboxId: string, now: string): Promise<boolean> {
  const result = await run(
    `UPDATE worker_dispatch_outbox SET state='leased', attempts=attempts+1, last_attempt_at=?, updated_at=?
     WHERE id=? AND state='pending' AND (next_retry_at IS NULL OR next_retry_at<=?)`,
    [now, now, outboxId, now],
  );
  return rowsAffected(result) > 0;
}

/** Record a terminal or retryable outcome with a fixed category only. */
async function recordOutcome(
  outboxId: string,
  attempts: number,
  result: WorkerDispatchResult | undefined,
  now: string,
): Promise<DispatchOutcome> {
  if (result?.ok) {
    // Persist only the run id returned by this very dispatch against this very
    // outbox row. Never look up the newest repo run or infer one from timing.
    // Acceptance is not execution: execution_status stays worker-owned.
    await run(
      `UPDATE worker_dispatch_outbox
       SET state='accepted', error_category=NULL, last_attempt_at=?, updated_at=?,
           workflow_run_id=COALESCE(?, workflow_run_id)
       WHERE id=?`,
      [now, now, result?.workflowRunId ?? null, outboxId],
    );
    return { ok: true, state: "accepted", errorCategory: null, attempts, claimed: true };
  }

  const { category, retryable } = categorize(result);
  const terminal = !retryable || attempts >= MAX_OUTBOX_ATTEMPTS;
  const effectiveCategory: OutboxErrorCategory = attempts >= MAX_OUTBOX_ATTEMPTS ? "exhausted" : category;
  const state: OutboxState = terminal ? "failed" : "pending";
  const retryAt = terminal ? null : nextRetryAt(attempts, now);

  await run(
    `UPDATE worker_dispatch_outbox
     SET next_retry_at=?, state=?, attempts=?, error_category=?, last_attempt_at=?, updated_at=?
     WHERE id=?`,
    [retryAt, state, attempts, effectiveCategory, now, now, outboxId],
  );
  logger.warn("Browser worker dispatch was not accepted.");
  return { ok: false, state, errorCategory: effectiveCategory, attempts, claimed: true };
}

/** Reference returned by enqueueBrowserApplyWithOutbox, or a legacy task id. */
export type OutboxTaskRef = { taskId: string; outboxId?: string };

/** Dispatch a claimed outbox task and durably record the result. */
export async function dispatchBrowserApplyOutbox(
  task: string | OutboxTaskRef,
  options: OutboxDispatchOptions = {},
): Promise<DispatchOutcome> {
  const now = options.now ?? nowIso();
  const dispatch = options.dispatchImpl ?? dispatchBrowserWorker;

  let outboxId = typeof task === "string" ? undefined : task.outboxId;
  let row: OutboxRow | undefined;
  if (outboxId) {
    row = await get<OutboxRow>("SELECT state, attempts FROM worker_dispatch_outbox WHERE id=?", [outboxId]);
  } else {
    const taskId = typeof task === "string" ? task : task.taskId;
    row = await get<OutboxRow>(
      `SELECT id, task_id, state, attempts, next_retry_at, last_attempt_at, error_category,
              created_at, updated_at, workflow_run_id, execution_status,
              tasks_processed, tasks_succeeded, tasks_failed
       FROM worker_dispatch_outbox WHERE task_id=?`,
      [taskId],
    );
    outboxId = row?.id;
  }
  if (!outboxId) {
    return { ok: false, state: "missing", errorCategory: null, attempts: 0, claimed: false, skipped: true };
  }
  // When the caller supplies the outbox id from the committed insert, the
  // conditional claim below is the authoritative guard; a row that cannot be
  // read (or was removed) simply fails to claim and is never dispatched.
  if (row?.state && row.state !== "pending") {
    // Already leased/accepted/failed: never re-dispatch a possibly-processing row.
    return { ok: false, state: row.state, errorCategory: null, attempts: Number(row.attempts ?? 0), claimed: false, skipped: true };
  }

  const attempts = Number(row?.attempts ?? 0) + 1;
  if (attempts >= MAX_OUTBOX_ATTEMPTS) {
    await run(
      `UPDATE worker_dispatch_outbox
       SET next_retry_at=NULL, state='failed', error_category='exhausted', attempts=?, updated_at=?
       WHERE id=? AND state='pending'`,
      [attempts, now, outboxId],
    );
    return { ok: false, state: "failed", errorCategory: "exhausted", attempts, claimed: false, skipped: true };
  }

  if (!(await claimOutboxRow(outboxId, now))) {
    // Another instance won the conditional update.
    return { ok: false, state: "leased", errorCategory: null, attempts, claimed: false, skipped: true };
  }

  let result: WorkerDispatchResult | undefined;
  try {
    result = await dispatch();
  } catch {
    // A thrown transport error is treated as an ambiguous network failure;
    // the caught value is discarded because it may contain the token.
    result = undefined;
  }
  return recordOutcome(outboxId, attempts, result, now);
}

/**
 * Queue-aware recovery. Recovers due pending rows, expired leases, retryable
 * failures and orphaned queued browser tasks. Every re-dispatch goes through
 * the same conditional claim so two concurrent ticks cannot double-dispatch.
 */
export async function recoverWorkerDispatchOutbox(
  options: RecoveryOptions = {},
): Promise<RecoverySummary> {
  const batchSize = Math.max(1, Math.min(MAX_RECOVERY_BATCH, Math.floor(options.batchSize ?? MAX_RECOVERY_BATCH)));
  const now = options.now ?? nowIso();
  const leaseCutoff = new Date(timestampMs(now) - DEFAULT_OUTBOX_LEASE_MS).toISOString();
  const dispatch = options.dispatchImpl ?? dispatchBrowserWorker;
  const summary: RecoverySummary = { scanned: 0, claimed: 0, accepted: 0, failed: 0, retryable: 0, orphaned: 0 };

  const candidates = await all<OutboxRow>(
    `SELECT id, task_id, state, attempts, next_retry_at, last_attempt_at, error_category,
            created_at, updated_at, workflow_run_id, execution_status,
            tasks_processed, tasks_succeeded, tasks_failed
     FROM worker_dispatch_outbox
     WHERE (state='pending' AND (next_retry_at IS NULL OR next_retry_at<=?))
        OR (state='failed' AND next_retry_at IS NOT NULL AND next_retry_at<=?)
        OR (state='leased' AND updated_at<=?)
     ORDER BY created_at ASC, id ASC LIMIT ?`,
    [now, now, leaseCutoff, batchSize],
  );
  summary.scanned = candidates.length;

  for (const candidate of candidates.slice(0, batchSize)) {
    if (candidate.state !== "pending") {
      // Only guarded re-queue of an expired lease or an explicitly retryable
      // failed row. Fresh leases (possibly processing) are never reset.
      const requeued = await run(
        `UPDATE worker_dispatch_outbox SET state='pending', next_retry_at=?, updated_at=?
         WHERE id=? AND ((state='leased' AND updated_at<=?) OR (state='failed' AND next_retry_at<=?))`,
        [now, candidate.id, leaseCutoff, now],
      );
      if (rowsAffected(requeued) === 0) continue;
    }

    const claimed = await claimOutboxRow(candidate.id, now);
    if (!claimed) continue;
    summary.claimed += 1;

    let result: WorkerDispatchResult | undefined;
    try {
      result = await dispatch();
    } catch {
      result = undefined;
    }
    const outcome = await recordOutcome(candidate.id, Number(candidate.attempts ?? 0) + 1, result, now);
    if (outcome.ok) summary.accepted += 1;
    else if (outcome.state === "failed") summary.failed += 1;
    else summary.retryable += 1;
  }

  const orphans = await all<{ id: string }>(
    `SELECT t.id FROM automation_tasks t
     LEFT JOIN worker_dispatch_outbox o ON o.task_id=t.id
     WHERE t.type='browser-apply' AND t.status='queued' AND t.next_run_at<=? AND o.id IS NULL
     ORDER BY t.created_at ASC LIMIT ?`,
    [now, batchSize],
  );

  for (const orphan of orphans.slice(0, batchSize)) {
    const outboxId = newId("obx");
    const inserted = await run(
      `INSERT INTO worker_dispatch_outbox (id, task_id, state, attempts, created_at, updated_at)
       VALUES (?, ?, 'pending', 0, ?, ?) ON CONFLICT(task_id) DO NOTHING`,
      [outboxId, orphan.id, now, now],
    );
    summary.orphaned += rowsAffected(inserted) > 0 ? 1 : 0;
    if (!(await claimOutboxRow(outboxId, now))) continue;
    summary.claimed += 1;

    let result: WorkerDispatchResult | undefined;
    try {
      result = await dispatch();
    } catch {
      result = undefined;
    }
    const outcome = await recordOutcome(outboxId, 1, result, now);
    if (outcome.ok) summary.accepted += 1;
    else if (outcome.state === "failed") summary.failed += 1;
    else summary.retryable += 1;
  }

  return summary;
}

/** Read a row including the execution counters written by the worker. */
export { readOutboxRow };
