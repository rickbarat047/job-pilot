import { affectedRows, all, get, newId, nowIso, parseJson, run } from "./db";
import { runDiscovery } from "./discovery";
import { createNotification, getPermissionsForUser } from "./repositories";
import { evaluatePermission } from "./permissions";
import { checkCompanyCareerPage } from "./companies/check";

type Row = Record<string, unknown>;

export type AutomationTaskType = "discovery" | "verify-jobs" | "career-page-check" | "daily-digest" | "auto-apply" | "browser-apply";

export async function enqueueTask(userId: string, type: AutomationTaskType, payload: Record<string, unknown> = {}, priority = 5): Promise<string> {
  const id = newId("tsk");
  const now = nowIso();
  await run(
    `INSERT INTO automation_tasks (id, user_id, type, status, priority, payload, attempts, max_attempts, next_run_at, created_at, updated_at)
     VALUES (?, ?, ?, 'queued', ?, ?, 0, 3, ?, ?, ?)`,
    [id, userId, type, priority, JSON.stringify(payload), now, now, now],
  );
  return id;
}

export async function retryTask(userId: string, taskId: string): Promise<void> {
  await run("UPDATE automation_tasks SET status='queued', attempts=0, next_run_at=?, last_error=NULL, updated_at=? WHERE id=? AND user_id=?", [nowIso(), nowIso(), taskId, userId]);
}

export async function processAutomationTasks(userId?: string, maxTasks = 4): Promise<{ processed: number; succeeded: number; failed: number }> {
  const now = nowIso();
  const where = userId ? "user_id = ? AND" : "";
  const params: (string | number)[] = userId ? [userId] : [];
  // Browser applications are long-running and are claimed by the external
  // Playwright worker. Never let the in-app processor consume or discard them.
  const tasks = await all<Row>(
    `SELECT * FROM automation_tasks WHERE ${where} status='queued' AND type <> 'browser-apply' AND next_run_at <= ? ORDER BY priority ASC, created_at ASC LIMIT ?`,
    [...params, now, maxTasks],
  );
  let processed = 0, succeeded = 0, failed = 0;
  for (const task of tasks) {
    const id = String(task.id);
    const uid = String(task.user_id);
    // Atomic claim: a concurrent processor (cron + user-triggered) must not
    // run the same queued task twice.
    const claim = await run("UPDATE automation_tasks SET status='running', locked_at=?, updated_at=? WHERE id=? AND status='queued'", [nowIso(), nowIso(), id]);
    if (affectedRows(claim) !== 1) continue;
    try {
      const payload = parseJson<Record<string, unknown>>(task.payload, {});
      await runTask(uid, String(task.type), payload);
      await run("UPDATE automation_tasks SET status='succeeded', updated_at=? WHERE id=?", [nowIso(), id]);
      succeeded++;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const attempts = Number(task.attempts) + 1;
      const maxAttempts = Number(task.max_attempts);
      const retryAt = new Date(Date.now() + Math.min(30, 2 ** attempts) * 60_000).toISOString();
      const status = attempts >= maxAttempts ? "failed" : "queued";
      await run("UPDATE automation_tasks SET status=?, attempts=?, next_run_at=?, last_error=?, updated_at=? WHERE id=?", [status, attempts, retryAt, message, nowIso(), id]);
      await run("INSERT INTO automation_logs (id, user_id, run_id, level, message, meta, created_at) VALUES (?, ?, NULL, 'error', ?, ?, ?)", [newId("log"), uid, `Task ${task.type} failed: ${message}`, JSON.stringify({ taskId: id }), nowIso()]);
      failed++;
    }
    processed++;
  }
  return { processed, succeeded, failed };
}

async function runTask(userId: string, type: string, payload: Record<string, unknown>): Promise<void> {
  switch (type) {
    case "discovery": {
      await runDiscovery(userId, { sourceKeys: Array.isArray(payload.sourceKeys) ? (payload.sourceKeys as string[]) : undefined, match: true });
      break;
    }
    case "career-page-check": {
      if (typeof payload.companyId === "string") await checkCompanyCareerPage(payload.companyId);
      break;
    }
    case "verify-jobs": {
      const jobs = await all<{ id: string; application_url: string }>("SELECT id, application_url FROM jobs WHERE status='active' ORDER BY last_verified_at ASC LIMIT 50");
      for (const job of jobs) {
        try {
          const response = await fetch(job.application_url, { method: "HEAD", signal: AbortSignal.timeout(10_000) });
          await run("UPDATE jobs SET last_verified_at=?, status=? WHERE id=?", [nowIso(), response.status >= 400 ? "expired" : "active", job.id]);
        } catch {
          await run("UPDATE jobs SET last_verified_at=? WHERE id=?", [nowIso(), job.id]);
        }
      }
      break;
    }
    case "daily-digest": {
      const { getDashboard } = await import("./repositories");
      const dashboard = await getDashboard(userId);
      const { createNotification } = await import("./repositories");
      await createNotification(userId, "digest", "Daily job digest", `You have ${dashboard.stats.matched} matched roles, ${dashboard.stats.pending} pending approvals and ${dashboard.stats.interviews} interviews in progress.`, "/dashboard");
      break;
    }
    case "auto-apply": {
      await runAutoApplyReviewNotifications(userId);
      break;
    }
    case "browser-apply": {
      // Browser tasks are claimed only by the external Playwright worker.
      throw new Error("Browser application tasks must be processed by the Playwright worker.");
    }
    default:
      throw new Error(`Unknown automation task type: ${type}`);
  }
}


/**
 * Level-4 "auto-apply" is review preparation only.
 *
 * Product rule: a tailored draft may be submitted only after the user
 * explicitly reviews and approves that draft, and submission itself is an
 * explicit user action. Automation therefore never approves a draft and
 * never enqueues a browser submission — at any autonomy level, in any
 * permission mode. Its only job here is to surface strong matches that are
 * waiting in Pending approval so the user can review them.
 *
 * Guardrails:
 *  - empty autoApplyCategories means NO categories (never "all");
 *  - a role family must be present and listed to qualify;
 *  - demo mode performs no automation action at all;
 *  - approval-mode settings are honoured by construction: nothing is
 *    approved or submitted here, whatever the mode;
 *  - notifications are de-duplicated against unread ones for the same
 *    application, so repeated runs do not spam the user.
 */
export async function runAutoApplyReviewNotifications(userId: string): Promise<{ notified: number }> {
  const permissions = await getPermissionsForUser(userId);
  if (permissions.autonomyLevel < 4) throw new Error("Auto-apply requires autonomy level 4.");
  const decision = evaluatePermission(permissions, "auto_apply");
  if (!decision.allowed) throw new Error(decision.reason);
  if (permissions.demoMode) return { notified: 0 };

  const categories = new Set(
    permissions.autoApplyCategories.map((value) => value.trim().toLowerCase()).filter(Boolean),
  );
  if (categories.size === 0) return { notified: 0 };

  const minScore = permissions.autoApplyMinScore || 85;
  const rows = await all<{ job_id: string; overall_score: number; title: string; role_family: string | null }>(
    `SELECT jm.job_id, jm.overall_score, j.title, jm.role_family FROM job_matches jm JOIN jobs j ON j.id = jm.job_id
     WHERE jm.user_id = ? AND jm.overall_score >= ? AND jm.qualified = 1 ORDER BY jm.overall_score DESC LIMIT 5`,
    [userId, minScore],
  );

  let notified = 0;
  for (const row of rows) {
    if (!row.role_family || !categories.has(String(row.role_family).toLowerCase())) continue;
    const application = await get<{ id: string; state: string }>(
      "SELECT id, state FROM applications WHERE user_id = ? AND job_id = ? ORDER BY created_at DESC LIMIT 1",
      [userId, row.job_id],
    );
    if (!application) continue;
    // Only drafts still awaiting the user's explicit review are surfaced.
    // Approved applications are left for the user's explicit submit action;
    // every other state is none of automation's business.
    if (application.state !== "Draft Ready" && application.state !== "Awaiting Approval") continue;

    const actionUrl = `/applications/${application.id}`;
    const existing = await get<{ id: string }>(
      "SELECT id FROM notifications WHERE user_id = ? AND action_url = ? AND read_at IS NULL LIMIT 1",
      [userId, actionUrl],
    );
    if (existing) continue;

    const unanswered = await get<{ c: number }>(
      `SELECT COUNT(*) as c FROM application_questions
       WHERE application_id = ? AND (sensitive = 1 OR requires_approval = 1)
         AND (answer IS NULL OR answer = '')`,
      [application.id],
    );
    const needsAnswers = Number(unanswered?.c ?? 0) > 0;
    await createNotification(
      userId,
      "application",
      needsAnswers ? "Draft needs your answers before approval" : "Draft ready for your review",
      needsAnswers
        ? `${row.title} is a strong match, but it has sensitive questions that need your answer before you can approve it.`
        : `${row.title} is a strong match and its tailored draft is waiting in Pending approval. Review and approve it before anything is submitted.`,
      actionUrl,
    );
    notified++;
  }
  return { notified };
}

export async function updateWorkerHeartbeat(status: "online" | "offline", meta: Record<string, unknown> = {}): Promise<void> {
  const now = nowIso();
  await run(
    "INSERT INTO worker_status (id, name, status, last_heartbeat, meta) VALUES ('playwright-worker','Playwright browser worker',?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status, last_heartbeat=excluded.last_heartbeat, meta=excluded.meta",
    [status, now, JSON.stringify(meta)],
  );
}

/**
 * Lease duration for the Playwright worker's "online" heartbeat.
 *
 * The browser-worker workflow schedules a one-shot job every 10 minutes and
 * allows each run up to 10 minutes (timeout-minutes). A healthy heartbeat plus
 * runtime and a grace allowance therefore justifies 30 minutes — 3x the
 * schedule interval — not 12 hours. GitHub may throttle scheduled runs to
 * 4-8h; when that happens the lease expires and the worker correctly shows as
 * stale instead of pretending a crashed worker is still available. Operators
 * can widen/narrow the lease with WORKER_ONLINE_WINDOW_MS (positive finite ms).
 */
export const DEFAULT_WORKER_ONLINE_WINDOW_MS = 30 * 60 * 1000;

export function workerOnlineWindowMs(env: Record<string, string | undefined> = process.env): number {
  const raw = env.WORKER_ONLINE_WINDOW_MS;
  if (!raw) return DEFAULT_WORKER_ONLINE_WINDOW_MS;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_WORKER_ONLINE_WINDOW_MS;
}

export interface WorkerStatusSnapshot {
  /** Raw status stored by the worker ("online" or "offline"). */
  status: string;
  /** Raw last heartbeat timestamp, or null when the worker was never seen. */
  lastHeartbeat: string | null;
  meta: Record<string, unknown>;
  /** True only for an unexpired, non-future "online" lease. */
  online: boolean;
  /** A parseable heartbeat exists, regardless of status or freshness. */
  recentlySeen: boolean;
  /** Actively processing: requires a live lease AND meta.processing === true. */
  processing: boolean;
  /** When the current lease expires, or null when there is no usable lease. */
  leaseExpiresAt: string | null;
}

function parseWorkerMeta(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  if (typeof value !== "string" || !value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function heartbeatTimestampMs(value: unknown): number {
  // Schema drift is real: src/lib/schema.ts stores last_heartbeat as TEXT
  // (SQLite returns an ISO string), while supabase/migrations/0001_schema.sql
  // uses timestamptz (node-postgres returns a Date). Accept both so a freshly
  // posted heartbeat is online on either provider.
  if (value instanceof Date) return value.getTime();
  if (typeof value !== "string" || !value) return Number.NaN;
  return Date.parse(value);
}

/**
 * Single source of truth for worker availability: distinguishes a fresh lease
 * ("online") from merely having heard from the worker ("recentlySeen") and from
 * actively running a task ("processing"). A stale heartbeat that still says
 * processing:true is crash evidence, not active work.
 */
export async function workerStatusSnapshot(): Promise<WorkerStatusSnapshot> {
  const row = await get<{ status?: string; last_heartbeat?: string | Date | null; meta?: unknown }>(
    "SELECT status, last_heartbeat, meta FROM worker_status WHERE id='playwright-worker'",
  );
  const status = typeof row?.status === "string" ? row.status : "offline";
  const meta = parseWorkerMeta(row?.meta);

  const heartbeatMs = heartbeatTimestampMs(row?.last_heartbeat);
  const recentlySeen = Number.isFinite(heartbeatMs);
  // Normalize to ISO so GET returns the same shape on SQLite and Postgres.
  const lastHeartbeat = recentlySeen ? new Date(heartbeatMs).toISOString() : null;
  const ageMs = Date.now() - heartbeatMs;
  const windowMs = workerOnlineWindowMs();
  // A future-dated heartbeat (clock skew) must not extend the lease, and an
  // explicit offline status ends it immediately.
  const online = status === "online" && recentlySeen && ageMs >= 0 && ageMs < windowMs;
  const processing = online && meta.processing === true;
  const leaseExpiresAt = status === "online" && recentlySeen && ageMs >= 0
    ? new Date(heartbeatMs + windowMs).toISOString()
    : null;

  return { status, lastHeartbeat, meta, online, recentlySeen, processing, leaseExpiresAt };
}

export async function workerIsOnline(): Promise<boolean> {
  return (await workerStatusSnapshot()).online;
}

export async function workerIsProcessing(): Promise<boolean> {
  return (await workerStatusSnapshot()).processing;
}






