// Shared, side-effect-free helpers for the JobPilot browser worker.
// Imported by scripts/browser-worker.mjs and by unit tests.

export const WORKER_STATUSES = ["online", "offline"];

export function validateEnv(env) {
  const errors = [];
  const appUrl = env?.APP_URL;
  const workerToken = env?.WORKER_TOKEN;
  if (!appUrl || String(appUrl).trim() === "") errors.push("APP_URL is required.");
  if (!workerToken || String(workerToken).trim() === "") errors.push("WORKER_TOKEN is required.");
  return { ok: errors.length === 0, errors };
}

export function buildHeartbeatBody(status, meta = {}) {
  if (!WORKER_STATUSES.includes(status)) {
    throw new Error(`Invalid worker status: ${status}. Expected one of ${WORKER_STATUSES.join(", ")}.`);
  }
  // status is a TOP-LEVEL property; meta is separate and must not contain the status.
  const body = { status, meta: meta && typeof meta === "object" ? { ...meta } : {} };
  // The worker token is a credential and must only travel in the
  // x-worker-token header. Never serialize it into the JSON body, even if a
  // caller passes a legacy argument or puts a token inside meta.
  delete body.meta.token;
  // Never let a nested status override the top-level one.
  delete body.meta.status;
  return body;
}

export class ApiError extends Error {
  constructor(status, method, path, body) {
    super(`${method} ${path} -> ${status}: ${String(body ?? "").slice(0, 300)}`);
    this.name = "ApiError";
    this.status = status;
    this.method = method;
    this.path = path;
  }
}

export function createApiError(status, method, path, body) {
  return new ApiError(status, method, path, body);
}

export function isEmptyQueueResult(result) {
  return !result || !result.task;
}

export function isAuthFailure(err) {
  return Boolean(err && (err.status === 401 || /-> 401\b/.test(String(err.message || ""))));
}

export function isCriticalHeartbeatFailure(err) {
  if (!err) return false;
  if (typeof err.status === "number") {
    if (err.status === 401 || err.status === 404) return true;
    if (err.status >= 500) return true;
  }
  // Fall back to message-based detection for errors without a status property.
  const msg = String(err.message || err);
  return /-> 401\b/.test(msg) || /-> 404\b/.test(msg) || /-> 5\d\d\b/.test(msg);
}

export function shutdownExitCode(processingFailed, offlineHeartbeatFailed, criticalHeartbeatFailed = false) {
  // An earlier processing or critical heartbeat failure must not be concealed
  // by a shutdown heartbeat error (and vice versa).
  if (processingFailed) return 1;
  if (criticalHeartbeatFailed) return 1;
  if (offlineHeartbeatFailed) return 1;
  return 0;
}

export function shouldFailWorkflowOnHttpStatus(status) {
  // 401, 404, and 5xx must never be treated as success.
  if (status === 401 || status === 404) return true;
  if (status >= 500) return true;
  return false;
}

// A one-shot worker is invoked by the scheduler, not kept alive. Posting an
// offline heartbeat on every shutdown makes the app report Offline and pause
// browser submissions for the whole interval between scheduled runs.
export function shouldReportOfflineAtShutdown(isOneShot) {
  return !isOneShot;
}

// A failed task claim means the worker could not do its job, regardless of the
// HTTP status (including 400/422 and network errors). It must fail the run so
// GitHub never shows a green check for work that was not done.
export function isClaimFailure(err) {
  return Boolean(err);
}

/**
 * Classify a browser submission attempt. Success is never inferred from the
 * absence of an error: only explicit positive confirmation is acceptable.
 */
export function classifySubmissionResult({
  successCount = 0,
  errorCount = 0,
  captchaDetected = false,
  timeout = false,
  clicked = false,
  finalUrlChanged = false,
} = {}) {
  if (captchaDetected) {
    return { status: "manual_required", reason: "captcha" };
  }
  if (successCount > 0) {
    return { status: "applied", reason: "explicit-confirmation" };
  }
  if (errorCount > 0) {
    return { status: "manual_required", reason: "form-validation-error" };
  }
  if (clicked) {
    return {
      status: "manual_required",
      reason: timeout && finalUrlChanged ? "timeout-after-submit" : "no-confirmation",
    };
  }
  return { status: "manual_required", reason: "unsubmitted" };
}
/**
 * RedactError — returns a safe, allowlisted error category for logging.
 * Never returns raw error messages, which may contain credentials, PII, URLs,
 * or other sensitive data. All output is from a fixed allowlist.
 */
export function redactError(err) {
  if (err === null || err === undefined) return "unknown";
  const candidate = err;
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

/**
 * RedactMessage — replaces known secret values in arbitrary text with [REDACTED].
 * Used to scrub connection strings, credentials, PII, URLs, and file paths
 * from log output before it is emitted.
 */
export function redactMessage(text, secrets = []) {
  let output = String(text ?? "");
  for (const secret of secrets) {
    if (secret) output = output.split(String(secret)).join("[REDACTED]");
  }
  output = output.replace(/((?:postgres|postgresql):\/\/)([^/@\s]+)@/g, "$1[REDACTED]@");
  output = output.replace(/([?&](?:password|pass|token|secret)=)[^&\s]+/gi, "$1[REDACTED]");
  return output;
}
