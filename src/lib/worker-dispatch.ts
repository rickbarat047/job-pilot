/**
 * Server-only helper: dispatch the GitHub Actions `browser-worker.yml` workflow.
 *
 * This is a signal only. The workflow pulls its own work from the app, so the
 * request body contains exactly `{ "ref": "main", "return_run_details": true }`
 * — no workflow inputs, no candidate data, no application data and no secrets.
 * `return_run_details` asks GitHub to include the run id in a 200/201 response;
 * that id is used only to associate the dispatch with its outbox row and is
 * verified by the worker's own `GITHUB_RUN_ID` reporting. The dispatch token is
 * read from the server environment only, is never logged, and is never
 * included in a returned value or error message.
 *
 * Do not import this module from client code.
 */
import { sanitizeRunId } from "./worker-execution";

const DEFAULT_DISPATCH_URL =
  "https://api.github.com/repos/rickbarat047/job-pilot/actions/workflows/browser-worker.yml/dispatches";
const DISPATCH_PATH =
  "/repos/rickbarat047/job-pilot/actions/workflows/browser-worker.yml/dispatches";
const TOKEN_ENV_KEY = "GITHUB_WORKER_DISPATCH_TOKEN";

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_RETRY_DELAY_MS = 250;
const DEFAULT_MAX_ATTEMPTS = 2;
const MAX_ALLOWED_ATTEMPTS = 3;
const MAX_RETRY_DELAY_MS = 2_000;
const MAX_TIMEOUT_MS = 60_000;

/** Only a token lookup is needed, so callers/tests can pass a minimal env. */
type EnvLike = Record<string, string | undefined>;

/**
 * E2E/staging-only override: point the dispatch at a local fake endpoint so no
 * real GitHub call occurs. It is deliberately narrow — production rejects it,
 * and non-production accepts only an http(s) loopback URL with no userinfo.
 * Errors are generic and never echo the override value or the bearer token.
 */
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

type UrlResult = { ok: true; url: string } | { ok: false; error: string };

function invalidUrl(error: string): UrlResult {
  return { ok: false, error };
}

function dispatchUrl(env: EnvLike): UrlResult {
  const apiUrl = env.GITHUB_API_URL;
  if (typeof apiUrl !== "string" || apiUrl.trim().length === 0) {
    return { ok: true, url: DEFAULT_DISPATCH_URL };
  }

  // An explicit production attempt is rejected outright: never let an env
  // value redirect a request carrying the dispatch token.
  // Check both the supplied env (tests) and the real process environment so a
  // caller cannot re-enable the override by omitting NODE_ENV in production.
  if (env.NODE_ENV === "production" || process.env.NODE_ENV === "production") {
    return invalidUrl("GITHUB_API_URL override is not allowed in production.");
  }

  let parsed: URL;
  try {
    parsed = new URL(apiUrl);
  } catch {
    return invalidUrl("GITHUB_API_URL override is not a valid URL.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return invalidUrl("GITHUB_API_URL override must use http or https.");
  }
  if (parsed.username || parsed.password) {
    return invalidUrl("GITHUB_API_URL override must not contain credentials.");
  }
  if (!LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
    return invalidUrl("GITHUB_API_URL override must use a loopback host.");
  }

  // Rebuild from a parsed URL so a query string or fragment cannot alter the
  // request target. Path prefixes (e.g. /v1) are preserved.
  parsed.pathname = `${parsed.pathname.replace(/\/+$/, "")}${DISPATCH_PATH}`;
  parsed.search = "";
  parsed.hash = "";
  return { ok: true, url: parsed.toString() };
}

export interface WorkerDispatchResult {
  ok: boolean;
  status?: number;
  error?: string;
  /** Validated GitHub run id when the response supplied one; otherwise null. */
  workflowRunId: string | null;
}

export interface WorkerDispatchOptions {
  /** Environment to read the dispatch token from. Defaults to `process.env`. */
  env?: EnvLike;
  /** Injectable fetch implementation. Defaults to the global fetch. */
  fetchImpl?: typeof fetch;
  /** Injectable delay between retries. Defaults to a bounded setTimeout. */
  sleep?: (ms: number) => Promise<void>;
  /** Per-attempt timeout in milliseconds. Defaults to 10_000, bounded to 60_000. */
  timeoutMs?: number;
  /** Delay before a retry in milliseconds. Defaults to 250, bounded to 2_000. */
  retryDelayMs?: number;
  /** Total number of attempts. Defaults to 2, bounded to 3. */
  maxAttempts?: number;
}

/** True only when a non-empty dispatch token is configured on the server. */
export function isWorkerDispatchConfigured(env: EnvLike = process.env): boolean {
  const token = env?.[TOKEN_ENV_KEY];
  return typeof token === "string" && token.trim().length > 0;
}

function boundedInt(value: number | undefined, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/** Status-only message: never includes a response body, header or token. */
function statusError(status: number): string {
  if (status === 401 || status === 403) {
    return `GitHub rejected the worker dispatch (${status}). Check the token and repository permissions.`;
  }
  if (status === 404) {
    return `GitHub worker dispatch endpoint not found (${status}).`;
  }
  if (status === 429) {
    return `GitHub rate limit reached (${status}). Please retry later.`;
  }
  if (status >= 500) {
    return `GitHub service error (${status}). Please retry later.`;
  }
  return `GitHub rejected the worker dispatch (${status}).`;
}

async function defaultSleep(ms: number): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/**
 * Extract only a decimal run id (1-20 digits) from a successful response body.
 * GitHub documents `workflow_run_id` as an int64, so a safe, non-negative
 * integer is converted to a string before the same sanitizer used by the
 * worker-side `GITHUB_RUN_ID` reporting validates it. Anything else — missing,
 * malformed, an object, a token or an attacker-supplied string — becomes null.
 */
function extractWorkflowRunId(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) return null;
  const raw = (payload as { workflow_run_id?: unknown }).workflow_run_id;
  if (typeof raw === "number") {
    if (!Number.isSafeInteger(raw) || raw < 0) return null;
    return sanitizeRunId(String(raw));
  }
  return sanitizeRunId(raw);
}

/**
 * 204 has no body; 200/201 may carry run details because we requested them.
 * A missing or unparsable body never fails the dispatch and is never logged.
 */
async function readWorkflowRunId(response: Response, status: number): Promise<string | null> {
  if (status !== 200 && status !== 201) return null;
  try {
    return extractWorkflowRunId(await response.json());
  } catch {
    return null;
  }
}

/**
 * Trigger the browser-worker workflow. Only 429, 5xx and network/timeout
 * failures are retried, at most twice, with a small bounded delay. 401/403/404
 * and all other 4xx responses fail immediately. The function never throws and
 * never returns or logs the dispatch token.
 */
export async function dispatchBrowserWorker(
  options: WorkerDispatchOptions = {},
): Promise<WorkerDispatchResult> {
  const env = options.env ?? process.env;
  const rawToken = env?.[TOKEN_ENV_KEY];
  if (typeof rawToken !== "string" || rawToken.trim().length === 0) {
    return { ok: false, error: `${TOKEN_ENV_KEY} is not configured.`, workflowRunId: null };
  }
  const token = rawToken.trim();

  const url = dispatchUrl(env);
  if (!url.ok) return { ok: false, error: url.error, workflowRunId: null };

  const maxAttempts = boundedInt(options.maxAttempts, DEFAULT_MAX_ATTEMPTS, 1, MAX_ALLOWED_ATTEMPTS);
  const timeoutMs = boundedInt(options.timeoutMs, DEFAULT_TIMEOUT_MS, 1, MAX_TIMEOUT_MS);
  const retryDelayMs = boundedInt(options.retryDelayMs, DEFAULT_RETRY_DELAY_MS, 0, MAX_RETRY_DELAY_MS);
  const sleep = options.sleep ?? defaultSleep;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;

  // Only the ref and the opt-in for run details. Never add `inputs`, candidate,
  // application, PII or secret data.
  const body = JSON.stringify({ ref: "main", return_run_details: true });
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json",
  };

  let lastStatus: number | undefined;
  let lastWasNetworkError = false;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetchImpl(url.url, {
        method: "POST",
        headers,
        body,
        signal: AbortSignal.timeout(timeoutMs),
      });

      const status = response.status;
      lastStatus = status;
      lastWasNetworkError = false;

      if (status >= 200 && status < 300) {
        return { ok: true, status, workflowRunId: await readWorkflowRunId(response, status) };
      }
      if (!isRetryableStatus(status)) {
        return { ok: false, status, error: statusError(status), workflowRunId: null };
      }
    } catch {
      // Network errors and timeouts are retryable. The caught error is
      // deliberately discarded: its message may contain the Authorization
      // header, and it must never reach a return value or a log.
      lastStatus = undefined;
      lastWasNetworkError = true;
    }

    if (attempt < maxAttempts) {
      try {
        await sleep(retryDelayMs);
      } catch {
        // A failed backoff delay must not turn this into a throwing call.
      }
    }
  }

  if (lastWasNetworkError) {
    return {
      ok: false,
      error: "Network error while dispatching the browser worker.",
      workflowRunId: null,
    };
  }
  return {
    ok: false,
    status: lastStatus,
    error: statusError(lastStatus ?? 503),
    workflowRunId: null,
  };
}
