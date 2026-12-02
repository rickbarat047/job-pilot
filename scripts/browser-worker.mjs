#!/usr/bin/env node
// Playwright browser worker for JobPilot AI — bounded one-shot cloud drain.
//
// A run starts with an online heartbeat, drains the queue sequentially, and
// exits cleanly once the queue has stayed empty for DRAIN_IDLE_MS or once
// MAX_RUNTIME_MS elapses. ONE_SHOT=1 keeps its historical meaning (a bounded
// cloud run) but no longer means "exactly one task". SIGTERM/SIGINT stop new
// claims, let the current task finish honestly, and post a single offline
// heartbeat. A best-effort execution report is posted at start and at shutdown
// with only sanitized metadata (run id, counters, status, error category).
//
// Required env:
//   APP_URL          e.g. https://jobpilot-ai-sand.vercel.app
//   WORKER_TOKEN     must match the app's WORKER_TOKEN (header only)
// Optional:
//   POLL_INTERVAL_MS       default 5000 (also the idle poll cadence)
//   HEARTBEAT_INTERVAL_MS  default 20000
//   HEADLESS               default true
//   BROWSER_TIMEOUT_MS     default 120000 (per-task timeout -> failed result)
//   DRAIN_IDLE_MS          default 35000 (idle window before a clean exit)
//   MAX_RUNTIME_MS         default 480000 (hard wall-clock cap; job timeout 10m)
//   ONE_SHOT               "1" = bounded drain (the cloud default)

import { pathToFileURL } from "node:url";
import {
  validateEnv,
  buildHeartbeatBody,
  createApiError,
  isEmptyQueueResult,
  isAuthFailure,
  isCriticalHeartbeatFailure,
  shutdownExitCode,
} from "./browser-worker-lib.mjs";
import { normalizeTaskResult } from "./persistent-worker.mjs";
import {
  createExecutionReporter,
  createNoopExecutionReporter,
  sanitizeErrorCategory,
} from "../src/lib/worker-execution.ts";

export const DRAIN_DEFAULTS = Object.freeze({
  drainIdleMs: 35_000,
  maxRuntimeMs: 8 * 60 * 1000,
  idlePollMs: 5_000,
  pollIntervalMs: 5_000,
  heartbeatIntervalMs: 20_000,
  requestTimeoutMs: 30_000,
});

export function positiveMs(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function defaultSleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const onAbort = () => {
      clearTimeout(timer);
      signal?.removeEventListener?.("abort", onAbort);
      resolve();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener?.("abort", onAbort);
      resolve();
    }, Math.max(0, ms));
    signal?.addEventListener?.("abort", onAbort, { once: true });
  });
}

function createLogger(log) {
  if (typeof log === "function") return log;
  if (log && typeof log === "object") {
    return (level, message) => {
      const fn = log[level] ?? log.info ?? log.log;
      if (typeof fn === "function") fn.call(log, message);
    };
  }
  return (level, message) => console.log(`[${level}] ${message}`);
}

/**
 * Bounded one-shot drain orchestrator. All I/O is injected (fetch, sleep, now,
 * signal, log, executeTask) so the drain can be tested with a virtual clock and
 * a fake HTTP endpoint — no browser, network, timer or credential required.
 */
export function createOneShotDrainWorker(options = {}) {
  const config = { ...DRAIN_DEFAULTS, ...(options.config ?? {}) };
  const deps = options.deps ?? {};
  const signal = deps.signal ?? new AbortController().signal;
  const now = typeof deps.now === "function" ? deps.now : Date.now;
  const sleep = typeof deps.sleep === "function" ? deps.sleep : defaultSleep;
  const fetchImpl = typeof deps.fetch === "function" ? deps.fetch : (...args) => globalThis.fetch(...args);
  const log = createLogger(deps.log);
  // Reporting is injected so tests can supply a fake. The default is a no-op;
  // main() supplies a real, header-only client.
  const executionReporter = deps.executionReporter ?? createNoopExecutionReporter();
  const token = String(deps.token ?? process.env.WORKER_TOKEN ?? "");
  const baseUrl = String(deps.baseUrl ?? process.env.APP_URL ?? "").replace(/\/$/, "");
  const execute = typeof deps.executeTask === "function" ? deps.executeTask : executeTask;
  const redact = (value) => {
    const text = String(value ?? "");
    return token && text ? text.split(token).join("[redacted]") : text;
  };

  const state = {
    heartbeats: 0,
    processingHeartbeats: 0,
    claims: 0,
    results: 0,
    tasksProcessed: 0,
    duplicateClaims: 0,
    polls: 0,
    lastHeartbeatAt: Number.NEGATIVE_INFINITY,
    claimedIds: new Set(),
    tasksSucceeded: 0,
    tasksFailed: 0,
    primaryErrorCategory: "none",
    startedAt: null,
    executionReportFailed: false,
    processingFailed: false,
    criticalHeartbeatFailed: false,
    offlineHeartbeatFailed: false,
    offlinePosted: false,
  };

  // Keep the first meaningful category only. Categories are enum values, never
  // raw messages, so nothing sensitive enters the execution report.
  function noteErrorCategory(err) {
    const category = sanitizeErrorCategory(err);
    if (category !== "none" && state.primaryErrorCategory === "none") {
      state.primaryErrorCategory = category;
    }
  }

  // One HTTP client for heartbeats, claims and results. The credential only
  // travels in the x-worker-token header — never in a JSON body or a log.
  function request(path, { method = "GET", body, abortable = true } = {}) {
    const controller = new AbortController();
    const forwardAbort = () => controller.abort();
    if (abortable && signal) {
      signal.addEventListener?.("abort", forwardAbort, { once: true });
      if (signal.aborted) forwardAbort();
    }
    return Promise.resolve(fetchImpl(`${baseUrl}${path}`, {
      method,
      headers: token ? { "content-type": "application/json", "x-worker-token": token } : { "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })).then(async (res) => {
      const text = await res.text();
      let json;
      try { json = JSON.parse(text); } catch { json = { raw: text }; }
      if (!res.ok) throw createApiError(res.status, method, path, text);
      return json;
    }).finally(() => {
      if (abortable) signal?.removeEventListener?.("abort", forwardAbort);
    });
  }

  async function sendHeartbeat(status, meta = {}, opts = {}) {
    await request("/api/automation/worker", {
      method: "POST",
      body: buildHeartbeatBody(status, {
        worker: "playwright",
        version: "3-bounded-drain",
        ats: "auto",
        processing: false,
        ...meta,
      }),
      abortable: opts.abortable !== false,
    });
    state.heartbeats += 1;
    state.lastHeartbeatAt = now();
    if (meta.processing === true) state.processingHeartbeats += 1;
  }

  const isFatal = (err) => isAuthFailure(err) || err?.status === 404;

  async function shutdown(exitReason = "idle") {
    // Exactly one offline heartbeat on any clean bounded exit (idle, max
    // runtime, or signal). It must survive a shutdown signal so the app does
    // not keep reporting an idle-but-online worker.
    if (!state.offlinePosted) {
      try {
        await sendHeartbeat("offline", { processing: false }, { abortable: false });
        state.offlinePosted = true;
      } catch (err) {
        state.offlineHeartbeatFailed = true;
        log("error", `offline heartbeat failed: ${redact(err?.message ?? err)}`);
      }
    }

    // Best-effort completion report with truthful counters. A reporting error
    // is recorded separately and must never change the drain outcome or exit
    // code — reporting is observability, not processing.
    const executionStatus =
      state.criticalHeartbeatFailed || state.processingFailed
        ? "failed"
        : exitReason === "signal"
          ? "cancelled"
          : "completed";
    try {
      await executionReporter.complete({
        executionStatus,
        tasksProcessed: state.tasksProcessed,
        tasksSucceeded: state.tasksSucceeded,
        tasksFailed: state.tasksFailed,
        errorCategory: state.primaryErrorCategory,
        startedAt: state.startedAt,
        completedAt: now(),
      });
    } catch (err) {
      state.executionReportFailed = true;
      log("error", `execution completion report failed: ${redact(err?.message ?? err)}`);
    }

    const exitCode = shutdownExitCode(
      state.processingFailed,
      state.offlineHeartbeatFailed,
      state.criticalHeartbeatFailed,
    );
    return { exitCode, state: { ...state, claimedIds: undefined } };
  }

  async function run() {
    const startedAt = now();
    state.startedAt = startedAt;
    const runtimeDeadline = startedAt + config.maxRuntimeMs;
    const aborted = () => Boolean(signal?.aborted);
    const expired = () => aborted() || now() >= runtimeDeadline;
    let exitReason = "idle";

    log("info", "one-shot browser worker starting (bounded drain)");

    // Best-effort start report. It runs before any claim but never blocks or
    // falsifies the drain: a reporting failure is logged and processing goes on.
    try {
      await executionReporter.start(startedAt);
    } catch (err) {
      state.executionReportFailed = true;
      log("error", `execution start report failed: ${redact(err?.message ?? err)}`);
    }

    // Startup heartbeat: online but idle. Auth/404/5xx are fatal and must fail
    // the run rather than silently claiming tasks with a broken credential.
    try {
      await sendHeartbeat("online", { processing: false });
    } catch (err) {
      state.criticalHeartbeatFailed = true;
      noteErrorCategory(err);
      log("error", `startup heartbeat failed: ${redact(err?.message ?? err)}`);
      if (isFatal(err)) {
        exitReason = "fatal";
        log("info", `bounded drain finishing (${exitReason})`);
        // No claim, no execution: the completion report must show zero work.
        return shutdown(exitReason);
      }
    }

    let idleSince = null;

    while (!expired()) {
      if (aborted()) { exitReason = "signal"; break; }
      if (now() >= runtimeDeadline) { exitReason = "max-runtime"; break; }
      state.polls += 1;

      // Refresh the idle lease. A transient failure is recorded but does not
      // abort the drain; a credential/route failure stops it immediately.
      if (!Number.isFinite(state.lastHeartbeatAt) || now() - state.lastHeartbeatAt >= config.heartbeatIntervalMs) {
        try {
          await sendHeartbeat("online", { processing: false });
        } catch (err) {
          if (isCriticalHeartbeatFailure(err) || isFatal(err)) {
            state.criticalHeartbeatFailed = true;
            noteErrorCategory(err);
            log("error", `lease heartbeat failed critically: ${redact(err?.message ?? err)}`);
            if (isFatal(err)) { exitReason = "fatal"; break; }
          } else {
            log("error", `lease heartbeat failed: ${redact(err?.message ?? err)}`);
          }
        }
      }

      let claimed;
      try {
        claimed = await request("/api/automation/worker/tasks/claim", { method: "POST", body: {} });
        state.claims += 1;
      } catch (err) {
        // An in-flight claim cancelled by a shutdown signal is not a failure;
        // any other claim error means no task was processed and must fail the run.
        if (!aborted()) state.processingFailed = true;
        noteErrorCategory(err);
        if (isCriticalHeartbeatFailure(err) || isFatal(err)) state.criticalHeartbeatFailed = true;
        log("error", `claim failed: ${redact(err?.message ?? err)}`);
        break;
      }

      // Empty queue: wait in short bounded polls. A task that appears during
      // the window resets it; if the whole window elapses, exit cleanly.
      if (isEmptyQueueResult(claimed)) {
        if (idleSince === null) idleSince = now();
        if (now() - idleSince >= config.drainIdleMs) { exitReason = "idle"; break; }
        const wait = Math.max(0, Math.min(
          config.idlePollMs,
          config.drainIdleMs - (now() - idleSince),
          runtimeDeadline - now(),
        ));
        await sleep(wait, signal);
        continue;
      }

      const taskId = claimed?.task?.id ?? claimed?.id ?? "unknown";
      // The claim endpoint is conditional/idempotent; this local set is a
      // second line of defence so a duplicated response is never executed twice.
      if (state.claimedIds.has(taskId)) {
        state.duplicateClaims += 1;
        log("warn", `duplicate claim ignored for ${taskId}; work already reported`);
        if (idleSince === null) idleSince = now();
        await sleep(Math.min(config.idlePollMs, Math.max(0, runtimeDeadline - now())), signal);
        continue;
      }

      idleSince = null; // a real task resets the idle window
      state.claimedIds.add(taskId);

      // Keep the lease fresh with processing:true for the whole task. The pump
      // unwinds as soon as the executor finishes or a shutdown is requested.
      let finished = false;
      const heartbeatPump = (async () => {
        while (!finished && !expired()) {
          await sleep(config.heartbeatIntervalMs, signal);
          if (finished || expired()) break;
          try {
            await sendHeartbeat("online", { processing: true, taskId });
          } catch (err) {
            log("error", `task heartbeat failed: ${redact(err?.message ?? err)}`);
          }
        }
      })();

      let raw;
      try {
        raw = await execute(claimed, {
          taskId,
          signal,
          now,
          sleep,
          redact,
          shouldStop: () => expired(),
          heartbeatNow: () => sendHeartbeat("online", { processing: true, taskId }).catch(() => {}),
        });
      } catch (err) {
        // Per-task timeout and other browser errors map to a truthful failed
        // result (see normalizeTaskResult), never a silent success.
        noteErrorCategory(err);
        const message = typeof err?.redactedMessage === "string" ? err.redactedMessage : redact(err?.message ?? err);
        raw = { status: "failed", message, finalUrl: err?.finalUrl ?? "", fieldsFilled: err?.fieldsFilled ?? [], screenshotPath: err?.screenshotPath ?? null };
      } finally {
        finished = true;
        await heartbeatPump.catch(() => {});
      }

      // A shutdown mid-task is honest: it can never be reported as Applied.
      if (aborted() && raw && raw.status === "applied") {
        raw = {
          ...raw,
          status: "manual_required",
          message: "Worker shut down before the application was confirmed; manual review required.",
          confirmation: undefined,
        };
      }

      const result = normalizeTaskResult(raw);
      const taskFailed = result.status === "failed";
      if (taskFailed) {
        state.processingFailed = true;
        noteErrorCategory(result);
      }

      let resultReported = false;
      try {
        await request(`/api/automation/worker/tasks/${encodeURIComponent(taskId)}/result`, {
          method: "POST",
          body: result,
          abortable: false, // a shutdown must not lose an honest outcome
        });
        state.results += 1;
        resultReported = true;
        log("info", `result reported for ${taskId}: ${result.status}${result.confirmation ? " (explicit confirmation)" : ""}`);
      } catch (err) {
        state.processingFailed = true;
        noteErrorCategory(err);
        log("error", `result report failed for ${taskId}: ${redact(err?.message ?? err)}`);
      }
      state.tasksProcessed += 1;
      // A task counts as failed if its result was failed OR could not be
      // reported. Never count an unconfirmed submission as a success.
      if (taskFailed || !resultReported) state.tasksFailed += 1;
      else state.tasksSucceeded += 1;

      // Clear processing so the idle lease never looks busy. At shutdown the
      // single offline heartbeat in shutdown() replaces this.
      if (!expired()) {
        try {
          await sendHeartbeat("online", { processing: false });
        } catch (err) {
          if (isCriticalHeartbeatFailure(err) || isFatal(err)) state.criticalHeartbeatFailed = true;
          log("error", `processing-clear heartbeat failed: ${redact(err?.message ?? err)}`);
        }
      }
    }

    // The loop condition can stop us during a sleep, before the in-loop reason
    // checks run. Record the governing stop reason explicitly here.
    if (exitReason === "idle") {
      if (aborted()) exitReason = "signal";
      else if (now() >= runtimeDeadline) exitReason = "max-runtime";
    }
    log("info", `bounded drain finishing (${exitReason})`);
    return shutdown(exitReason);
  }

  return { run, state, sendHeartbeat };
}

// ---------- Browser document download / field helpers ----------
async function downloadDocument(doc, taskId, tmpDir) {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const baseUrl = String(process.env.APP_URL ?? "").replace(/\/$/, "");
  const token = String(process.env.WORKER_TOKEN ?? "");
  const url = doc.downloadUrl.startsWith("http") ? doc.downloadUrl : `${baseUrl}${doc.downloadUrl}`;
  const res = await fetch(url, { headers: { "x-worker-token": token } });
  if (!res.ok) throw new Error(`document download failed: ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const filePath = path.join(tmpDir, `${doc.id}-${doc.filename || "resume"}`);
  fs.writeFileSync(filePath, buf);
  return filePath;
}

function fieldMatchers() {
  return [
    { keys: ["full name", "name", "full_name", "applicant name"], value: (c) => c.fullName },
    { keys: ["email", "e-mail", "email address"], value: (c) => c.email },
    { keys: ["phone", "mobile", "telephone", "contact number"], value: (c) => c.phone },
    { keys: ["city", "location city"], value: (c) => c.city },
    { keys: ["state", "province"], value: (c) => c.state },
    { keys: ["country"], value: (c) => c.country },
    { keys: ["linkedin"], value: (c) => c.linkedinUrl },
    { keys: ["github"], value: (c) => c.githubUrl },
    { keys: ["portfolio", "website", "personal site"], value: (c) => c.portfolioUrl },
    { keys: ["headline", "current title", "job title"], value: (c) => c.headline },
    { keys: ["summary", "about", "cover letter", "introduction"], value: (c) => c.summary },
    { keys: ["experience", "years of experience", "total experience"], value: (c) => c.experienceYears },
    { keys: ["degree", "qualification"], value: (c) => c.degree },
    { keys: ["university", "college", "institute"], value: (c) => c.university },
    { keys: ["graduation", "graduation year", "passing year"], value: (c) => c.graduationYear },
    { keys: ["cgpa", "gpa", "percentage"], value: (c) => c.cgpa },
    { keys: ["notice period", "notice"], value: (c) => c.noticePeriod },
    { keys: ["current status", "employment status"], value: (c) => c.currentStatus },
  ];
}

// ---------- ATS detection ----------
function detectAts(url) {
  const u = (url || "").toLowerCase();
  if (u.includes("greenhouse.io") || u.includes("boards.greenhouse")) return "greenhouse";
  if (u.includes("lever.co") || u.includes("jobs.lever")) return "lever";
  if (u.includes("ashbyhq.com") || u.includes("jobs.ashby")) return "ashby";
  if (u.includes("smartrecruiters.com")) return "smartrecruiters";
  if (u.includes("myworkdayjobs.com") || u.includes("workday.com")) return "workday";
  return "generic";
}

async function tmpDir() {
  const os = await import("node:os");
  const path = await import("node:path");
  const fs = await import("node:fs");
  const d = path.join(os.tmpdir(), `jobpilot-worker-${Date.now()}`);
  fs.mkdirSync(d, { recursive: true });
  return d;
}

// ---------- Generic heuristic filler (fallback) ----------
async function fillGeneric(page, candidate, documents, answers, fieldsFilled) {
  const inputs = await page.locator("input, textarea, select").all();
  for (const input of inputs) {
    try {
      const type = (await input.getAttribute("type")) || "text";
      if (["hidden", "submit", "button", "image", "checkbox", "radio", "file"].includes(type)) continue;
      const name = (await input.getAttribute("name")) || "";
      const placeholder = (await input.getAttribute("placeholder")) || "";
      const id = (await input.getAttribute("id")) || "";
      const ariaLabel = (await input.getAttribute("aria-label")) || "";
      let labelText = "";
      if (id) {
        const lab = page.locator(`label[for="${id}"]`);
        if (await lab.count()) labelText = (await lab.first().innerText()).trim();
      }
      const haystack = [name, placeholder, id, ariaLabel, labelText].join(" ").toLowerCase();
      if (!haystack.trim()) continue;

      let filled = false;
      for (const m of fieldMatchers()) {
        if (m.keys.some((k) => haystack.includes(k))) {
          const val = m.value(candidate);
          if (val === null || val === undefined || val === "") continue;
          const str = String(val);
          if (type.startsWith("select")) {
            try { await input.selectOption({ label: str }); } catch { await input.selectOption(str).catch(() => {}); }
          } else {
            await input.fill(str);
          }
          fieldsFilled.push(name || id || labelText || haystack.trim().slice(0, 40));
          filled = true;
          break;
        }
      }
      if (filled) continue;
      for (const a of answers || []) {
        if (!a.answer) continue;
        const q = String(a.question).toLowerCase();
        if (q && haystack.includes(q.slice(0, 25))) {
          await input.fill(String(a.answer));
          fieldsFilled.push(name || id || labelText || "custom-answer");
          break;
        }
      }
    } catch { /* ignore per-field */ }
  }

  const resumeDoc = (documents || []).find((d) => /resume|cv/i.test(d.kind || d.filename || "")) || (documents || [])[0];
  if (resumeDoc) {
    let resumePath = null;
    try { resumePath = await downloadDocument(resumeDoc, null, await tmpDir()); } catch (e) {
      console.error("resume download failed: %s", redact(e instanceof Error ? e.message : String(e)));
    }
    if (resumePath) {
      const fileInputs = await page.locator("input[type=file]").all();
      for (const fi of fileInputs) {
        try { await fi.setInputFiles(resumePath); fieldsFilled.push("resume-upload"); } catch { /* ignore */ }
      }
    }
  }
}

// ---------- ATS adapters (Phase 2: per-platform selectors) ----------
async function tryFill(page, selector, value, fieldsFilled, label) {
  if (!value) return false;
  try {
    const loc = page.locator(selector).first();
    if (await loc.count() === 0) return false;
    const tag = await loc.evaluate((el) => el.tagName.toLowerCase());
    if (tag === "select") {
      await loc.selectOption({ label: String(value) }).catch(async () => { await loc.selectOption(String(value)).catch(() => {}); });
    } else {
      await loc.fill(String(value));
    }
    fieldsFilled.push(label);
    return true;
  } catch {
    return false;
  }
}

async function tryUpload(page, selector, filePath, fieldsFilled) {
  if (!filePath) return false;
  try {
    const loc = page.locator(selector).first();
    if (await loc.count() === 0) return false;
    await loc.setInputFiles(filePath);
    fieldsFilled.push("resume-upload");
    return true;
  } catch {
    return false;
  }
}

async function fillGreenhouse(page, candidate, documents, answers, fieldsFilled) {
  await tryFill(page, 'input[name="first_name"], #first_name', candidate.fullName?.split(" ")[0], fieldsFilled, "first_name");
  await tryFill(page, 'input[name="last_name"], #last_name', candidate.fullName?.split(" ").slice(1).join(" "), fieldsFilled, "last_name");
  await tryFill(page, 'input[name="email"], #email', candidate.email, fieldsFilled, "email");
  await tryFill(page, 'input[name="phone"], #phone', candidate.phone, fieldsFilled, "phone");
  await tryFill(page, 'input[name="location"], #location', [candidate.city, candidate.state, candidate.country].filter(Boolean).join(", "), fieldsFilled, "location");
  await tryFill(page, 'textarea[name="cover_letter"], #cover_letter', candidate.summary, fieldsFilled, "cover_letter");
  await tryFill(page, 'input[name="urls[LinkedIn]"], input[name*="linkedin" i]', candidate.linkedinUrl, fieldsFilled, "linkedin");
  await tryFill(page, 'input[name="urls[Portfolio]"], input[name*="portfolio" i], input[name*="website" i]', candidate.portfolioUrl, fieldsFilled, "portfolio");
  const resumeDoc = (documents || []).find((d) => /resume|cv/i.test(d.kind || d.filename || "")) || (documents || [])[0];
  if (resumeDoc) {
    let rp = null;
    try { rp = await downloadDocument(resumeDoc, null, await tmpDir()); } catch {}
    if (rp) {
      const uploaded = await tryUpload(page, 'input[type="file"][name*="resume" i], input[type="file"]#resume, input[type="file"]', rp, fieldsFilled);
      if (!uploaded) await tryUpload(page, 'input[type="file"]', rp, fieldsFilled);
    }
  }
  for (const a of answers || []) {
    if (!a.answer) continue;
    const q = String(a.question).toLowerCase().slice(0, 30);
    const inputs = await page.locator("input, textarea, select").all();
    for (const inp of inputs) {
      try {
        const name = (await inp.getAttribute("name")) || "";
        const id = (await inp.getAttribute("id")) || "";
        const placeholder = (await inp.getAttribute("placeholder")) || "";
        const haystack = [name, id, placeholder].join(" ").toLowerCase();
        if (haystack.includes(q.slice(0, 20))) {
          const type = (await inp.getAttribute("type")) || "text";
          if (type.startsWith("select")) await inp.selectOption(String(a.answer)).catch(() => {});
          else await inp.fill(String(a.answer));
          fieldsFilled.push(`custom:${q.slice(0, 20)}`);
        }
      } catch { /* ignore */ }
    }
  }
  await fillGeneric(page, candidate, documents, answers, fieldsFilled);
}

async function fillLever(page, candidate, documents, answers, fieldsFilled) {
  await tryFill(page, 'input[name="name"], input[name="full_name"]', candidate.fullName, fieldsFilled, "name");
  await tryFill(page, 'input[name="email"]', candidate.email, fieldsFilled, "email");
  await tryFill(page, 'input[name="phone"]', candidate.phone, fieldsFilled, "phone");
  await tryFill(page, 'input[name="org"], input[name="current_company"]', candidate.headline, fieldsFilled, "org");
  await tryFill(page, 'input[name="urls[LinkedIn]"], input[name*="linkedin" i]', candidate.linkedinUrl, fieldsFilled, "linkedin");
  await tryFill(page, 'input[name="urls[GitHub]"], input[name*="github" i]', candidate.githubUrl, fieldsFilled, "github");
  await tryFill(page, 'input[name="urls[Portfolio]"], input[name*="portfolio" i], input[name*="website" i]', candidate.portfolioUrl, fieldsFilled, "portfolio");
  await tryFill(page, 'textarea[name="comments"], textarea[name="additional"]', candidate.summary, fieldsFilled, "comments");
  const resumeDoc = (documents || []).find((d) => /resume|cv/i.test(d.kind || d.filename || "")) || (documents || [])[0];
  if (resumeDoc) {
    let rp = null;
    try { rp = await downloadDocument(resumeDoc, null, await tmpDir()); } catch {}
    if (rp) await tryUpload(page, 'input[type="file"], input[name="resume"]', rp, fieldsFilled);
  }
  for (const a of answers || []) {
    if (!a.answer) continue;
    const q = String(a.question).toLowerCase().slice(0, 30);
    const inputs = await page.locator("input, textarea, select").all();
    for (const inp of inputs) {
      try {
        const name = (await inp.getAttribute("name")) || "";
        const placeholder = (await inp.getAttribute("placeholder")) || "";
        const haystack = [name, placeholder].join(" ").toLowerCase();
        if (haystack.includes(q.slice(0, 20))) {
          const type = (await inp.getAttribute("type")) || "text";
          if (type.startsWith("select")) await inp.selectOption(String(a.answer)).catch(() => {});
          else await inp.fill(String(a.answer));
          fieldsFilled.push(`custom:${q.slice(0, 20)}`);
        }
      } catch { /* ignore */ }
    }
  }
  await fillGeneric(page, candidate, documents, answers, fieldsFilled);
}

async function fillAshby(page, candidate, documents, answers, fieldsFilled) {
  await tryFill(page, 'input[name="firstName"], input[name="first_name"]', candidate.fullName?.split(" ")[0], fieldsFilled, "first_name");
  await tryFill(page, 'input[name="lastName"], input[name="last_name"]', candidate.fullName?.split(" ").slice(1).join(" "), fieldsFilled, "last_name");
  await tryFill(page, 'input[name="email"]', candidate.email, fieldsFilled, "email");
  await tryFill(page, 'input[name="phone"]', candidate.phone, fieldsFilled, "phone");
  await tryFill(page, 'input[name="linkedinUrl"], input[name*="linkedin" i]', candidate.linkedinUrl, fieldsFilled, "linkedin");
  await tryFill(page, 'input[name="githubUrl"], input[name*="github" i]', candidate.githubUrl, fieldsFilled, "github");
  await tryFill(page, 'input[name="websiteUrl"], input[name*="website" i], input[name*="portfolio" i]', candidate.portfolioUrl, fieldsFilled, "portfolio");
  await tryFill(page, 'textarea[name="coverLetter"], textarea[name*="cover" i]', candidate.summary, fieldsFilled, "cover_letter");
  const resumeDoc = (documents || []).find((d) => /resume|cv/i.test(d.kind || d.filename || "")) || (documents || [])[0];
  if (resumeDoc) {
    let rp = null;
    try { rp = await downloadDocument(resumeDoc, null, await tmpDir()); } catch {}
    if (rp) await tryUpload(page, 'input[type="file"]', rp, fieldsFilled);
  }
  for (const a of answers || []) {
    if (!a.answer) continue;
    const q = String(a.question).toLowerCase().slice(0, 30);
    const inputs = await page.locator("input, textarea, select").all();
    for (const inp of inputs) {
      try {
        const name = (await inp.getAttribute("name")) || "";
        const id = (await inp.getAttribute("id")) || "";
        const placeholder = (await inp.getAttribute("placeholder")) || "";
        const haystack = [name, id, placeholder].join(" ").toLowerCase();
        if (haystack.includes(q.slice(0, 20))) {
          const type = (await inp.getAttribute("type")) || "text";
          if (type.startsWith("select")) await inp.selectOption(String(a.answer)).catch(() => {});
          else await inp.fill(String(a.answer));
          fieldsFilled.push(`custom:${q.slice(0, 20)}`);
        }
      } catch { /* ignore */ }
    }
  }
  await fillGeneric(page, candidate, documents, answers, fieldsFilled);
}

async function fillSmartRecruiters(page, candidate, documents, answers, fieldsFilled) {
  await tryFill(page, 'input[name="firstName"], input[name="first_name"]', candidate.fullName?.split(" ")[0], fieldsFilled, "first_name");
  await tryFill(page, 'input[name="lastName"], input[name="last_name"]', candidate.fullName?.split(" ").slice(1).join(" "), fieldsFilled, "last_name");
  await tryFill(page, 'input[name="email"]', candidate.email, fieldsFilled, "email");
  await tryFill(page, 'input[name="phone"]', candidate.phone, fieldsFilled, "phone");
  const resumeDoc = (documents || []).find((d) => /resume|cv/i.test(d.kind || d.filename || "")) || (documents || [])[0];
  if (resumeDoc) {
    let rp = null;
    try { rp = await downloadDocument(resumeDoc, null, await tmpDir()); } catch {}
    if (rp) await tryUpload(page, 'input[type="file"]', rp, fieldsFilled);
  }
  await fillGeneric(page, candidate, documents, answers, fieldsFilled);
}

async function fillWorkday(page, candidate, documents, answers, fieldsFilled) {
  // Workday: account creation + multi-step wizard; generic fill is insufficient.
  await fillGeneric(page, candidate, documents, answers, fieldsFilled);
}

const ADAPTERS = {
  greenhouse: fillGreenhouse,
  lever: fillLever,
  ashby: fillAshby,
  smartrecruiters: fillSmartRecruiters,
  workday: fillWorkday,
  generic: (page, c, d, a, f) => fillGeneric(page, c, d, a, f),
};

// ---------- Execution ----------
async function executeTask(taskPayload, ctx = {}) {
  const { task, application, job, candidate, documents, answers, submit } = taskPayload;
  const shouldStop = typeof ctx.shouldStop === "function" ? ctx.shouldStop : () => false;
  const heartbeatNow = typeof ctx.heartbeatNow === "function" ? ctx.heartbeatNow : async () => {};
  const redact = typeof ctx.redact === "function" ? ctx.redact : (value) => String(value ?? "");
  const headless = process.env.HEADLESS !== "false";
  const browserTimeoutMs = Number(process.env.BROWSER_TIMEOUT_MS || 120_000);
  const ats = detectAts(job?.applicationUrl);
  console.log("ATS detected:", ats);

  // Playwright is loaded lazily so this module can be imported for unit tests
  // without launching a browser or requiring the dependency at import time.
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ headless });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(browserTimeoutMs);
  const fieldsFilled = [];
  let finalUrl = "";
  let screenshotPath = null;
  try {
    if (!job?.applicationUrl) throw new Error("Job has no application URL.");
    await page.goto(job.applicationUrl, { waitUntil: "domcontentloaded", timeout: browserTimeoutMs });
    await page.waitForTimeout(2000);
    if (shouldStop()) {
      return { status: "manual_required", message: "Worker shutting down before form fill; manual review required.", finalUrl: page.url(), fieldsFilled, screenshotPath: null };
    }
    await heartbeatNow().catch(() => {});

    const adapter = ADAPTERS[ats] || ADAPTERS.generic;
    await adapter(page, candidate, documents, answers, fieldsFilled);

    const os = await import("node:os");
    const path = await import("node:path");
    const fs = await import("node:fs");
    const shotDir = path.join(os.tmpdir(), "jobpilot-shots");
    fs.mkdirSync(shotDir, { recursive: true });
    screenshotPath = path.join(shotDir, `${task.id}.png`);
    await page.screenshot({ path: screenshotPath, fullPage: false }).catch(() => { screenshotPath = null; });

    finalUrl = page.url();

    if (submit === false) {
      return { status: "manual_required", message: `submit=false; form prepared via ${ats} adapter for manual completion.`, finalUrl, fieldsFilled, screenshotPath };
    }

    if (shouldStop()) {
      return { status: "manual_required", message: "Worker shutting down before submission; manual review required.", finalUrl, fieldsFilled, screenshotPath };
    }

    const btnSelectors = [
      'button[type="submit"]',
      'input[type="submit"]',
      'button:has-text("Submit")',
      'button:has-text("Apply")',
      'button:has-text("Send")',
      'button:has-text("Continue")',
      'button:has-text("Next")',
    ];
    let clicked = false;
    for (const sel of btnSelectors) {
      const btn = page.locator(sel).first();
      if (await btn.count()) {
        try {
          await btn.click({ timeout: 5000 });
          clicked = true;
          break;
        } catch { /* try next */ }
      }
    }
    if (!clicked) {
      return { status: "manual_required", message: `Form filled (${ats} adapter) but no submit button found; manual completion required.`, finalUrl, fieldsFilled, screenshotPath };
    }
    await page.waitForTimeout(3000);
    if (shouldStop()) {
      return { status: "manual_required", message: "Worker shut down after submit but before confirmation; manual review required.", finalUrl: page.url(), fieldsFilled, screenshotPath };
    }
    finalUrl = page.url();
    const successText = await page.locator("text=/thank you|application received|submitted|success|we.?ve received/i").count();
    if (successText > 0) {
      // An explicit employer confirmation is required before "applied" can be
      // reported anywhere. normalizeTaskResult() enforces this again.
      return {
        status: "applied",
        confirmation: "explicit employer confirmation text on result page",
        message: `Application submitted via ${ats} adapter.`,
        finalUrl,
        fieldsFilled,
        screenshotPath,
      };
    }
    const errorText = await page.locator("text=/required|invalid|error|please fill/i").count();
    if (errorText > 0) {
      return { status: "manual_required", message: `${ats} adapter submitted but validation errors detected; manual review required.`, finalUrl, fieldsFilled, screenshotPath };
    }
    // Never infer success from the absence of an error. Without explicit
    // employer confirmation the outcome is uncertain and must be reviewed.
    return { status: "manual_required", message: `Submit clicked via ${ats} adapter but no explicit confirmation was found; manual review required.`, finalUrl, fieldsFilled, screenshotPath };
  } catch (err) {
    // A shutdown mid-task is not a submission failure: the outcome is simply
    // unconfirmed and must be reviewed by a human, never marked Applied.
    if (ctx.signal?.aborted || shouldStop()) {
      return { status: "manual_required", message: "Worker shut down before the application was confirmed; manual review required.", finalUrl, fieldsFilled, screenshotPath: null };
    }
    let shot = null;
    try {
      const os = await import("node:os");
      const path = await import("node:path");
      const fs = await import("node:fs");
      const shotDir = path.join(os.tmpdir(), "jobpilot-shots");
      fs.mkdirSync(shotDir, { recursive: true });
      shot = path.join(shotDir, `${task.id}-error.png`);
      await page.screenshot({ path: shot }).catch(() => { shot = null; });
    } catch { /* ignore */ }
    throw Object.assign(err instanceof Error ? err : new Error(String(err)), { screenshotPath: shot, fieldsFilled, finalUrl, redactedMessage: redact(err instanceof Error ? err.message : String(err)) });
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

// ---------- CLI entrypoint ----------
async function main() {
  const check = validateEnv(process.env);
  if (!check.ok) {
    for (const error of check.errors) console.error(error);
    process.exitCode = 1;
    return;
  }

  const controller = new AbortController();
  let signalled = false;
  const onSignal = (name) => {
    if (!signalled) {
      signalled = true;
      console.log(`${name} received; stopping new claims and draining the current task`);
    }
    controller.abort();
  };
  process.on("SIGINT", () => onSignal("SIGINT"));
  process.on("SIGTERM", () => onSignal("SIGTERM"));

  const config = {
    baseUrl: String(process.env.APP_URL).replace(/\/$/, ""),
    token: String(process.env.WORKER_TOKEN),
    pollIntervalMs: positiveMs(process.env.POLL_INTERVAL_MS, DRAIN_DEFAULTS.pollIntervalMs),
    idlePollMs: Math.min(positiveMs(process.env.POLL_INTERVAL_MS, DRAIN_DEFAULTS.idlePollMs), DRAIN_DEFAULTS.idlePollMs),
    heartbeatIntervalMs: positiveMs(process.env.HEARTBEAT_INTERVAL_MS, DRAIN_DEFAULTS.heartbeatIntervalMs),
    drainIdleMs: positiveMs(process.env.DRAIN_IDLE_MS, DRAIN_DEFAULTS.drainIdleMs),
    maxRuntimeMs: positiveMs(process.env.MAX_RUNTIME_MS, DRAIN_DEFAULTS.maxRuntimeMs),
    requestTimeoutMs: DRAIN_DEFAULTS.requestTimeoutMs,
  };

  const runtimeTimer = setTimeout(() => {
    console.log(`maximum runtime ${config.maxRuntimeMs}ms reached; shutting down gracefully`);
    controller.abort();
  }, config.maxRuntimeMs);
  runtimeTimer.unref?.();

  // Best-effort execution reporting. The run id comes from GitHub's
  // GITHUB_RUN_ID (read inside the helper); no task data or PII is sent.
  const executionReporter = createExecutionReporter({
    baseUrl: config.baseUrl,
    token: config.token,
    fetchImpl: (input, init) => globalThis.fetch(input, init),
    now: Date.now,
    onError: (category) => console.warn(`execution reporting issue (${category})`),
  });

  const worker = createOneShotDrainWorker({
    config,
    deps: {
      baseUrl: config.baseUrl,
      token: config.token,
      fetch: globalThis.fetch.bind(globalThis),
      sleep: defaultSleep,
      now: Date.now,
      signal: controller.signal,
      log: (level, message) => {
        if (level === "error") console.error(message);
        else if (level === "warn") console.warn(message);
        else console.log(message);
      },
      executeTask,
      executionReporter,
    },
  });

  try {
    const summary = await worker.run();
    process.exitCode = summary.exitCode;
  } finally {
    clearTimeout(runtimeTimer);
  }
}

const argv1 = process.argv[1];
let invokedDirectly = false;
try {
  invokedDirectly = Boolean(argv1) && import.meta.url === pathToFileURL(argv1).href;
} catch {
  invokedDirectly = false;
}
if (invokedDirectly) {
  main().catch((err) => {
    console.error("fatal worker error: %s", redact(err instanceof Error ? err.message : String(err)));
    process.exitCode = 1;
  });
}
