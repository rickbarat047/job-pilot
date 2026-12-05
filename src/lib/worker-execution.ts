/**
 * Pure, side-effect-free helpers for recording cloud worker execution metadata.
 *
 * Contract and privacy rules:
 *  - Only a fixed whitelist of fields is ever sent: a numeric GitHub run id,
 *    a small status enum, three non-negative counters, a sanitized error
 *    category and two timestamps. Candidate data, task payloads, raw error
 *    messages, tokens and any other PII are never included.
 *  - The credential travels only in an `x-worker-token` header, never in a
 *    JSON body, a return value, an error message or a log.
 *  - Reporting is best effort: a reporter never throws and never changes the
 *    worker's truthful outcome.
 *
 * Persistence target: the additive `worker_dispatch_outbox` columns owned by
 * another agent (`workflow_run_id`, `execution_status`, `tasks_processed`,
 * `tasks_succeeded`, `tasks_failed`). The authenticated worker API route that
 * maps this body onto those columns lives outside this change's allowed file
 * set, so this module exposes the pure builder and an injectable, header-only
 * client. A missing/404 endpoint is simply logged as a sanitized category and
 * never fails the run.
 */

export type ExecutionStatus = "starting" | "completed" | "failed" | "cancelled";

export type ErrorCategory =
  | "none"
  | "auth"
  | "network"
  | "http_4xx"
  | "http_5xx"
  | "timeout"
  | "execution"
  | "unknown";

export const EXECUTION_ENDPOINT = "/api/automation/worker/execution";

export interface ExecutionBody {
  workflowRunId: string | null;
  executionStatus: ExecutionStatus;
  tasksProcessed: number;
  tasksSucceeded: number;
  tasksFailed: number;
  errorCategory: ErrorCategory;
  startedAt: string | null;
  completedAt: string | null;
}

export interface EnvLike {
  GITHUB_RUN_ID?: string;
  [key: string]: string | undefined;
}

const RUN_ID_RE = /^\d{1,20}$/;
const STATUSES: ExecutionStatus[] = ["starting", "completed", "failed", "cancelled"];
const CATEGORIES: ErrorCategory[] = [
  "none",
  "auth",
  "network",
  "http_4xx",
  "http_5xx",
  "timeout",
  "execution",
  "unknown",
];

/** Only a decimal GitHub run id is accepted; everything else becomes null. */
export function sanitizeRunId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return RUN_ID_RE.test(trimmed) ? trimmed : null;
}

/** Reads the run id from GITHUB_RUN_ID (set automatically by GitHub Actions). */
export function resolveWorkflowRunId(env: EnvLike = process.env): string | null {
  return sanitizeRunId(env?.GITHUB_RUN_ID);
}

/**
 * Map any error to a small fixed category. The original message is inspected
 * only for keywords and is never returned, echoed or stored.
 */
export function sanitizeErrorCategory(err: unknown): ErrorCategory {
  if (err === null || err === undefined || err === false) return "none";

  const candidate = err as { status?: unknown; message?: unknown };
  const status = typeof candidate?.status === "number" ? candidate.status : undefined;
  if (status === 401 || status === 403) return "auth";
  if (status === 408 || status === 429) return "timeout";
  if (typeof status === "number" && status >= 500) return "http_5xx";
  if (typeof status === "number" && status >= 400) return "http_4xx";

  const raw =
    typeof candidate?.message === "string"
      ? candidate.message
      : typeof err === "string"
        ? err
        : String(err ?? "");
  const message = raw.toLowerCase();
  if (!message || message === "[object object]") return "unknown";

  if (/\btimeout\b|timed out|deadline|aborted/.test(message)) return "timeout";
  if (/unauthor|forbidden|invalid worker token|\b401\b|\b403\b/.test(message)) return "auth";
  if (/fetch failed|network|econn|enotfound|socket|\bdns\b/.test(message)) return "network";
  if (/\b5\d\d\b/.test(message)) return "http_5xx";
  if (/\b4\d\d\b/.test(message)) return "http_4xx";
  if (/execution|browser|claim|result/.test(message)) return "execution";
  return "unknown";
}

function count(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function isoOrNull(value: unknown): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export interface ExecutionBodyInput {
  workflowRunId?: string | null;
  executionStatus?: ExecutionStatus;
  tasksProcessed?: number;
  tasksSucceeded?: number;
  tasksFailed?: number;
  errorCategory?: ErrorCategory;
  startedAt?: number | null;
  completedAt?: number | null;
}

/**
 * Build the exact, whitelisted body. Unknown keys are dropped by construction,
 * so a caller can never smuggle a token, a task payload or candidate PII into
 * the report.
 */
export function buildExecutionBody(input: ExecutionBodyInput = {}): ExecutionBody {
  const status = STATUSES.indexOf(input.executionStatus as ExecutionStatus) >= 0
    ? (input.executionStatus as ExecutionStatus)
    : "starting";
  const category = CATEGORIES.indexOf(input.errorCategory as ErrorCategory) >= 0
    ? (input.errorCategory as ErrorCategory)
    : "unknown";

  return {
    workflowRunId: sanitizeRunId(input.workflowRunId),
    executionStatus: status,
    tasksProcessed: count(input.tasksProcessed),
    tasksSucceeded: count(input.tasksSucceeded),
    tasksFailed: count(input.tasksFailed),
    errorCategory: category,
    startedAt: isoOrNull(input.startedAt),
    completedAt: isoOrNull(input.completedAt),
  };
}

export interface ExecutionCompletion {
  executionStatus?: ExecutionStatus;
  tasksProcessed?: number;
  tasksSucceeded?: number;
  tasksFailed?: number;
  errorCategory?: ErrorCategory;
  error?: unknown;
  startedAt?: number | null;
  completedAt?: number | null;
}

export interface ExecutionReporter {
  start(startedAt?: number): Promise<void>;
  complete(input?: ExecutionCompletion): Promise<void>;
}

export interface ExecutionReporterOptions {
  baseUrl: string;
  token: string;
  /** Injectable HTTP client; defaults to the global fetch. */
  fetchImpl?: (input: string, init: any) => Promise<any>;
  /** Defaults to EXECUTION_ENDPOINT. */
  endpoint?: string;
  workflowRunId?: string | null;
  /** Environment to read GITHUB_RUN_ID from; defaults to process.env. */
  env?: Record<string, string | undefined>;
  now?: () => number;
  /** Bounds the default HTTP client so reporting can never hang shutdown. */
  timeoutMs?: number;
  /** Receives only a sanitized category, never a raw error or message. */
  onError?: (category: ErrorCategory) => void;
  /**
   * Injectable delay for the bounded HTTP 409 correlation retry. Tests pass a
   * recorder so no real time is spent waiting.
   */
  sleep?: (ms: number) => Promise<void>;
  /** Total attempts, including the first, for HTTP 409 correlation failures. */
  maxCorrelationRetries?: number;
}

const DEFAULT_MAX_CORRELATION_RETRIES = 3;
const CORRELATION_RETRY_BASE_DELAY_MS = 250;

/**
 * Create a best-effort reporter. `start` and `complete` always resolve: a
 * network error or a non-2xx response is reported through `onError` as a
 * sanitized category and never fails the worker run.
 */
export function createExecutionReporter(options: ExecutionReporterOptions): ExecutionReporter {
  const fetchImpl =
    options.fetchImpl ??
    ((input: string, init: any) =>
      globalThis.fetch(input as any, {
        ...(init ?? {}),
        signal: AbortSignal.timeout(
          Number.isFinite(options.timeoutMs) && (options.timeoutMs as number) > 0
            ? (options.timeoutMs as number)
            : 5_000,
        ),
      }));
  const token = String(options.token ?? "");
  const baseUrl = String(options.baseUrl ?? "").replace(/\/$/, "");
  const endpoint = options.endpoint ?? EXECUTION_ENDPOINT;
  const now = typeof options.now === "function" ? options.now : Date.now;
  const env = options.env ?? process.env;
  const workflowRunId = sanitizeRunId(options.workflowRunId) ?? resolveWorkflowRunId(env);
  let startedAtMs: number | null = null;
  const sleep: (ms: number) => Promise<void> =
    typeof options.sleep === "function"
      ? options.sleep
      : (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const correlationAttempts =
    Number.isFinite(options.maxCorrelationRetries) && (options.maxCorrelationRetries as number) > 0
      ? Math.floor(options.maxCorrelationRetries as number)
      : DEFAULT_MAX_CORRELATION_RETRIES;

  async function post(body: ExecutionBody): Promise<void> {
    try {
      for (let attempt = 0; attempt < correlationAttempts; attempt += 1) {
        const response = await fetchImpl(`${baseUrl}${endpoint}`, {
          method: "POST",
          headers: token
            ? { "content-type": "application/json", "x-worker-token": token }
            : { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        if (response && response.ok !== false) return;
        const status = typeof response?.status === "number" ? response.status : 503;
        // HTTP 409 means the run id has not been stored on the outbox row yet.
        // Retry only this temporary correlation failure, with a bounded budget
        // and capped backoff; every other failure is reported immediately.
        if (status === 409 && attempt + 1 < correlationAttempts) {
          await sleep(CORRELATION_RETRY_BASE_DELAY_MS * 2 ** attempt);
          continue;
        }
        options.onError?.(sanitizeErrorCategory({ status }));
        return;
      }
    } catch (err) {
      // Only the category leaves this function; the caught error may contain a
      // header, a token or PII and is never returned or logged verbatim.
      options.onError?.(sanitizeErrorCategory(err));
    }
  }

  return {
    async start(startedAt) {
      startedAtMs =
        typeof startedAt === "number" && Number.isFinite(startedAt) ? startedAt : now();
      await post(buildExecutionBody({
        workflowRunId,
        executionStatus: "starting",
        startedAt: startedAtMs,
        completedAt: null,
      }));
    },
    async complete(input = {}) {
      const category = input.errorCategory ?? sanitizeErrorCategory(input.error);
      await post(buildExecutionBody({
        workflowRunId,
        executionStatus: input.executionStatus ?? "completed",
        tasksProcessed: input.tasksProcessed,
        tasksSucceeded: input.tasksSucceeded,
        tasksFailed: input.tasksFailed,
        errorCategory: category,
        startedAt: input.startedAt ?? startedAtMs,
        completedAt: input.completedAt ?? now(),
      }));
    },
  };
}

/** A safe no-op used when reporting is not configured (e.g. local tests). */
export function createNoopExecutionReporter(): ExecutionReporter {
  return {
    async start() {},
    async complete() {},
  };
}
