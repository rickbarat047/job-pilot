#!/usr/bin/env node
// End-to-end discovery → tailor → approve → submit → browser worker verification.
// Uses only localhost services and a disposable PostgreSQL database.
// No production data, credentials, AI provider or email service is contacted.

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

// Reuse the already-tested staging sanitizer instead of inventing a second one.
// Node 26 strips TypeScript types natively (the staging runner uses the same import).
const { assertStagingConfig, restrictedStagingEnv } = await import(
  new URL("../../src/lib/staging-guard.ts", import.meta.url).href
);

const repoRoot = process.cwd();
const APP_PORT = Number(process.env.E2E_APP_PORT ?? 3100);
const STUB_PORT = Number(process.env.E2E_STUB_PORT ?? 4599);
const DB_PORT = Number(process.env.E2E_DB_PORT ?? 55432);
const DB_USER = process.env.E2E_DB_USER ?? "postgres";
const DB_PASSWORD = process.env.E2E_DB_PASSWORD ?? "";
const DB_NAME = process.env.E2E_DB_NAME ?? "jobpilot_e2e";
const APP_URL = `http://127.0.0.1:${APP_PORT}`;
const STUB_URL = `http://127.0.0.1:${STUB_PORT}`;
const DATABASE_URL = `postgres://${encodeURIComponent(DB_USER)}:${encodeURIComponent(DB_PASSWORD)}@127.0.0.1:${DB_PORT}/${DB_NAME}?sslmode=disable`;
const WORKER_TOKEN = "e2e-worker-token";
const EMAIL = `e2e-${Date.now()}@example.test`;
const password = "TestPassword123!";
const maildir = mkdtempSync(join(tmpdir(), "jp-e2e-"));
const fixturePath = join(repoRoot, "scripts", "e2e", "fixtures.json");
const SAFETY_MARKER = "jobpilot-e2e-disposable";
const DISPOSABLE_DB_RE = /^jobpilot_e2e(?:_[a-z0-9_-]+)?$/;
const localAppConfig = {
  APP_URL,
  DATABASE_URL,
  WORKER_TOKEN,
  NODE_ENV: "development",
  E2E_ALLOW_FIXTURE: "1",
  E2E_FIXTURE_JOBS: fixturePath,
  AI_BASE_URL: `${STUB_URL}/v1`,
  AI_API_KEY: "e2e-local-key",
  STORAGE_DIR: join(maildir, "storage"),
};

assertStagingConfig(localAppConfig);

/** Minimal child environment: allowlisted keys only, with production integrations neutralised. */
function isolatedEnv(extra = {}) {
  const child = restrictedStagingEnv(localAppConfig);
  // Next.js loads the repository .env file itself and does not overwrite keys
  // already present in process.env, so explicit empty values are required.
  for (const key of [
    "SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_STORAGE_BUCKET",
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_SECURE",
    "SMTP_USER",
    "SMTP_PASSWORD",
    "SMTP_FROM",
    "RESEND_API_KEY",
    "SENTRY_DSN",
    "NEXT_PUBLIC_SENTRY_DSN",
    "CRON_SECRET",
    "UPSTASH_REDIS_REST_URL",
    "UPSTASH_REDIS_REST_TOKEN",
    "VAPID_PUBLIC_KEY",
    "VAPID_PRIVATE_KEY",
  ]) {
    child[key] = "";
  }
  return {
    ...child,
    DATABASE_SSL: "false",
    E2E_SAFETY_MARKER: SAFETY_MARKER,
    GITHUB_API_URL: STUB_URL,
    GITHUB_WORKER_DISPATCH_TOKEN: "e2e-dispatch-token",
    NEXT_TELEMETRY_DISABLED: "1",
    ...extra,
  };
}

async function assertDisposableDatabase(pool) {
  if (process.env.E2E_SAFETY_MARKER !== SAFETY_MARKER) {
    throw new Error(`E2E_SAFETY_MARKER must equal ${SAFETY_MARKER} before destructive E2E cleanup.`);
  }
  if (!DISPOSABLE_DB_RE.test(DB_NAME)) {
    throw new Error("E2E_DB_NAME must match jobpilot_e2e[_suffix] before destructive E2E cleanup.");
  }
  const { rows } = await pool.query(
    "SELECT current_database() AS db, current_user AS usr, " +
      "COALESCE(inet_server_addr()::text,'local') AS server_addr, " +
      "COALESCE(inet_client_addr()::text,'local') AS client_addr",
  );
  const target = rows[0] || {};
  const normalize = (value) => String(value ?? "local").split("/")[0].replace(/^::ffff:/, "").replace(/^\[|\]$/g, "");
  const serverHost = normalize(target.server_addr);
  const clientHost = normalize(target.client_addr);
  // Addresses are intentionally diagnostic only: GitHub Actions maps a published
  // container port to a Docker bridge address, so neither endpoint is loopback
  // even though the target is an explicitly named disposable database.
  if (target.db !== DB_NAME || target.usr !== DB_USER) {
    throw new Error(
      `Refusing E2E cleanup: unexpected database identity (db=${target.db}, user=${target.usr}, ` +
        `client=${clientHost}, server=${serverHost}); expected ${DB_NAME}/${DB_USER}.`,
    );
  }
  await pool.query("CREATE TABLE IF NOT EXISTS e2e_safety_marker (marker text primary key)");
  await pool.query("INSERT INTO e2e_safety_marker (marker) VALUES ($1) ON CONFLICT (marker) DO NOTHING", [SAFETY_MARKER]);
  const marked = await pool.query("SELECT 1 FROM e2e_safety_marker WHERE marker = $1", [SAFETY_MARKER]);
  if (marked.rows.length !== 1) {
    throw new Error("Refusing E2E cleanup: disposable database safety marker could not be verified.");
  }
  check("disposable database identity verified", true, `${target.db}/${target.usr}/${serverHost} (client ${clientHost})`);
}

async function applyMigrations(pool) {
  for (const file of ["0001_schema.sql", "0003_push_subscriptions.sql", "0006_worker_dispatch_outbox.sql", "0008_mobile_auth.sql"]) {
    const sql = readFileSync(join(repoRoot, "supabase", "migrations", file), "utf8");
    await pool.query(sql);
  }
  check("disposable schema applied from migrations", true);
}

function storageFile(relativePath) {
  return join(maildir, "storage", relativePath);
}

const children = [];
let failures = 0;
let checks = 0;

function check(name, condition, detail = "") {
  checks += 1;
  if (condition) console.log(`  PASS ${name}`);
  else {
    failures += 1;
    console.error(`  FAIL ${name}${detail ? `: ${detail}` : ""}`);
  }
}

function start(name, command, args, env) {
  const child = spawn(command, args, {
    cwd: repoRoot,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (chunk) => process.stdout.write(`[${name}] ${chunk}`));
  child.stderr.on("data", (chunk) => process.stderr.write(`[${name}] ${chunk}`));
  children.push(child);
  return child;
}

async function waitFor(url, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      /* still starting */
    }
    await delay(500);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function api(method, path, body, { cookie = "", token = "" } = {}) {
  const headers = {
    origin: APP_URL,
    accept: "application/json",
  };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (cookie) headers.cookie = cookie;
  if (token) headers["x-worker-token"] = token;
  const response = await fetch(`${APP_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON response */
  }
  return { status: response.status, json, text, cookie: response.headers.get("set-cookie")?.split(";")[0] || "" };
}

async function waitForWorker() {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const response = await api("GET", "/api/automation/worker");
    if (response.json?.online) return;
    await delay(500);
  }
  throw new Error("Worker did not come online");
}

async function main() {
  console.log("JP-016 E2E — isolated discovery-to-application verification\n");

  const pg = await import("pg");
  const pool = new pg.Pool({ connectionString: DATABASE_URL, ssl: false, max: 2 });
  await assertDisposableDatabase(pool);
  await applyMigrations(pool);
  await pool.query("TRUNCATE TABLE users, jobs, automation_tasks, automation_runs, worker_status CASCADE");

  start("stub", process.execPath, ["scripts/e2e/stub-server.mjs"], isolatedEnv({ E2E_STUB_PORT: String(STUB_PORT) }));
  await waitFor(`${STUB_URL}/health`);
  const invalidSubmit = await fetch(`${STUB_URL}/submit/check`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: "name=&email=",
  });
  const invalidBody = await invalidSubmit.text();
  check(
    "fake employer rejects incomplete form",
    invalidSubmit.status === 400 && invalidBody.includes("Error: required field missing") && !invalidBody.includes("Thank you"),
    String(invalidSubmit.status),
  );
  const validSubmit = await fetch(`${STUB_URL}/submit/check`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: "name=Test+User&email=test%40example.test",
  });
  const validBody = await validSubmit.text();
  check(
    "fake employer confirms valid form",
    validSubmit.status === 200 && validBody.includes("Thank you"),
    String(validSubmit.status),
  );

  start("app", process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", String(APP_PORT)], isolatedEnv());
  await waitFor(`${APP_URL}/api/health`);

  console.log("Stage A — account and permissions");
  const registration = await api("POST", "/api/auth/register", {
    name: "E2E Candidate",
    email: EMAIL,
    password,
  });
  check("register creates session", registration.status === 200, registration.text.slice(0, 200));
  const cookie = registration.cookie;
  const userId = registration.json?.user?.id;
  check("session cookie captured", Boolean(cookie));
  check("user id returned", Boolean(userId));

  await pool.query(
    `INSERT INTO user_permissions
       (user_id, autonomy_level, search_jobs, analyze_jobs, match_jobs, generate_resumes,
        generate_cover_letters, save_drafts, submit_applications, send_recruiter_emails,
        answer_sensitive_questions, share_personal_info, auto_apply_min_score, demo_mode)
     VALUES ($1,4,'automatic','automatic','automatic','automatic','automatic','automatic',
       'automatic','automatic','automatic','automatic',1,0)
     ON CONFLICT (user_id) DO UPDATE SET
       autonomy_level=4, submit_applications='automatic', demo_mode=0, auto_apply_min_score=1`,
    [userId],
  );
  await pool.query(
    `UPDATE candidate_profiles SET full_name='E2E Candidate', email=$2, phone='9876543210',
       city='Bengaluru', state='Karnataka', country='India', degree='B.Tech',
       university='Test University', headline='Software Engineer',
       summary='Verified engineer with Python, React and SQL experience.' WHERE user_id=$1`,
    [userId, EMAIL],
  );
  for (const name of ["Python", "React", "SQL"]) {
    await pool.query(
      `INSERT INTO candidate_skills (user_id, name, category, proficiency)
       VALUES ($1,$2,'technical','expert') ON CONFLICT (user_id,name) DO NOTHING`,
      [userId, name],
    );
  }
  await pool.query(
    `UPDATE candidate_preferences SET target_roles=$2::jsonb WHERE user_id=$1`,
    [userId, JSON.stringify(["Software Engineer", "Backend Engineer"])],
  );

  console.log("Stage B — discovery and matching");
  const discovery = await api("POST", "/api/discovery/run", { sourceKeys: ["fixture"], rescore: false }, { cookie });
  check("discovery succeeds", discovery.status === 200, discovery.text.slice(0, 300));
  const jobsResult = await pool.query(
    `SELECT j.id, j.title, j.application_url, m.overall_score FROM jobs j
     JOIN job_matches m ON m.job_id = j.id AND m.user_id = $1 ORDER BY j.title`,
    [userId],
  );
  check("fixture jobs discovered", jobsResult.rows.length === 3, `got ${jobsResult.rows.length}`);
  check("jobs matched for user", jobsResult.rows.every((row) => Number(row.overall_score) > 0));

  console.log("Stage C — tailor, approve and submit");
  const firstJob = jobsResult.rows.find((row) => row.title === "Software Engineer");
  check("fixture job URL points to local stub", String(firstJob?.application_url).startsWith(STUB_URL));
  const tailor = await api("POST", `/api/jobs/${firstJob.id}/tailor`, {}, { cookie });
  check("tailor succeeds", tailor.status === 200, tailor.text.slice(0, 300));
  check("AI stub was used", tailor.json?.provider === "ai", `provider=${tailor.json?.provider}`);
  const applicationId = tailor.json?.applicationId;
  check("application id returned", Boolean(applicationId));

  const approve = await api("POST", `/api/applications/${applicationId}/approve`, {}, { cookie });
  check("approve succeeds", approve.status === 200, approve.text.slice(0, 200));

  const heartbeat = await api("POST", "/api/automation/worker", { status: "online", meta: { e2e: true } }, { token: WORKER_TOKEN });
  check("worker heartbeat accepted", heartbeat.status === 200, heartbeat.text.slice(0, 200));
  await waitForWorker();

  const submit = await api("POST", `/api/applications/${applicationId}/submit`, { method: "browser" }, { cookie });
  check("browser submission queued", submit.status === 200, submit.text.slice(0, 300));
  const taskId = submit.json?.taskId;
  check("worker task created", Boolean(taskId));

  console.log("Stage D — real browser worker");
  const worker = await new Promise((resolve) => {
    const child = start("worker", process.execPath, ["scripts/browser-worker.mjs"], isolatedEnv({
      HEADLESS: "true",
      ONE_SHOT: "1",
      DRAIN_IDLE_MS: "1000",
      MAX_RUNTIME_MS: "120000",
      POLL_INTERVAL_MS: "1000",
    }));
    let output = "";
    child.stdout.on("data", (c) => (output += c));
    child.stderr.on("data", (c) => (output += c));
    child.on("close", (code) => resolve({ code, output }));
    setTimeout(() => child.kill("SIGKILL"), 120_000).unref();
  });
  check("browser worker exits successfully", worker.code === 0, worker.output.slice(-800));
  check("worker reported explicit confirmation", /confirmation|applied/i.test(worker.output), worker.output.slice(-400));

  console.log("Stage E — database evidence");
  const appRow = await pool.query(
    `SELECT state, applied_at, application_method FROM applications WHERE id=$1`,
    [applicationId],
  );
  check("application state is Applied", appRow.rows[0]?.state === "Applied", JSON.stringify(appRow.rows[0]));
  check("applied_at recorded", Boolean(appRow.rows[0]?.applied_at));
  check("application method is browser", appRow.rows[0]?.application_method === "browser");
  const eventRows = await pool.query(
    `SELECT event_type, detail FROM application_events WHERE application_id=$1 ORDER BY created_at`,
    [applicationId],
  );
  check("browser submit event recorded", eventRows.rows.some((r) => r.event_type === "application.submitted_browser"));
  const taskRow = await pool.query(`SELECT status FROM automation_tasks WHERE id=$1`, [taskId]);
  check("worker task succeeded", taskRow.rows[0]?.status === "succeeded");
  const runRow = await pool.query(
    `SELECT status FROM automation_runs WHERE user_id=$1 ORDER BY started_at DESC LIMIT 1`,
    [userId],
  );
  check("discovery run succeeded", runRow.rows[0]?.status === "succeeded");

  console.log("Stage F — failure scenarios");
  const noToken = await api("POST", "/api/automation/worker/tasks/claim", {});
  check("claim without worker token is rejected", noToken.status === 401, String(noToken.status));

  const secondJob = jobsResult.rows.find((row) => row.title === "Backend Engineer");
  const secondTailor = await api("POST", `/api/jobs/${secondJob.id}/tailor`, {}, { cookie });
  const secondApp = secondTailor.json?.applicationId;
  check("second application drafted", Boolean(secondApp), secondTailor.text.slice(0, 200));
  const bypass = await api("POST", `/api/applications/${secondApp}/submit`, { method: "browser" }, { cookie });
  check("approval bypass rejected", bypass.status >= 400 && bypass.status < 500, String(bypass.status));

  const before = await pool.query(
    `SELECT count(*)::int AS n FROM application_events WHERE application_id=$1 AND event_type='application.submitted_browser'`,
    [applicationId],
  );
  const duplicate = await api(
    "POST",
    `/api/automation/worker/tasks/${taskId}/result`,
    { status: "applied", message: "duplicate result", confirmation: "Thank you" },
    { token: WORKER_TOKEN },
  );
  const after = await pool.query(
    `SELECT count(*)::int AS n FROM application_events WHERE application_id=$1 AND event_type='application.submitted_browser'`,
    [applicationId],
  );
  check(
    "duplicate callback is reported as already recorded",
    duplicate.status === 200 &&
      (duplicate.json?.duplicate === true || duplicate.json?.status === "duplicate"),
    JSON.stringify(duplicate.json ?? {}),
  );
  check(
    "duplicate result does not emit duplicate events",
    after.rows[0].n === before.rows[0].n,
    `${before.rows[0].n} -> ${after.rows[0].n}`,
  );

  console.log("Stage G — account deletion against real Postgres");

  async function registerDeletionUser(email) {
    const res = await api("POST", "/api/auth/register", {
      name: "Deletion Test",
      email,
      password: "E2ePassw0rd!",
    });
    check(`deletion user registered (${email})`, res.status === 200 && Boolean(res.cookie), res.text.slice(0, 200));
    const { rows } = await pool.query("SELECT id FROM users WHERE email=$1", [email]);
    return { cookie: res.cookie, id: rows[0]?.id ?? "" };
  }

  async function seedResumeFile(userId, fileId, relativePath, contents = "e2e-file") {
    const absolute = storageFile(relativePath);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, contents);
    await pool.query(
      `INSERT INTO uploaded_resumes (id, user_id, filename, mime_type, size, storage_path)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [fileId, userId, "e2e.pdf", "application/pdf", Buffer.byteLength(contents), relativePath],
    );
  }

  const other = await registerDeletionUser("del-other@example.test");
  const otherPath = `users/${other.id}/cv/other.pdf`;
  await seedResumeFile(other.id, "del_other_file", otherPath);

  const happy = await registerDeletionUser("del-happy@example.test");
  const happyPath = `users/${happy.id}/cv/happy.pdf`;
  await seedResumeFile(happy.id, "del_happy_file", happyPath);
  await pool.query(
    `INSERT INTO candidate_skills (id, user_id, name) VALUES ($1, $2, $3)`,
    ["del_happy_skill", happy.id, "TypeScript"],
  );
  await pool.query(
    `INSERT INTO jobs (id, title, company_name, application_url, source, source_job_id, fingerprint)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      "del_happy_job",
      "Staff Engineer",
      "E2E Corp",
      `${STUB_URL}/apply/del-happy`,
      "e2e",
      "del-happy",
      "del-happy-fingerprint",
    ],
  );
  await pool.query(
    `INSERT INTO applications (id, user_id, job_id, duplicate_key) VALUES ($1, $2, $3, $4)`,
    ["del_happy_app", happy.id, "del_happy_job", "del-happy"],
  );
  const docPath = `users/${happy.id}/applications/del_happy_app/cover-letter.pdf`;
  const docAbsolute = storageFile(docPath);
  mkdirSync(dirname(docAbsolute), { recursive: true });
  writeFileSync(docAbsolute, "e2e-doc");
  await pool.query(
    `INSERT INTO application_documents (id, application_id, kind, filename, path) VALUES ($1, $2, $3, $4, $5)`,
    ["del_happy_doc", "del_happy_app", "cover-letter", "cover-letter.pdf", docPath],
  );

  const beforeDelete = await api("GET", "/api/settings/account", undefined, { cookie: happy.cookie });
  check("deletion user account is readable before deletion", beforeDelete.status === 200, beforeDelete.text.slice(0, 200));
  const happyDelete = await api("DELETE", "/api/settings/account", undefined, { cookie: happy.cookie });
  check("account deletion returns success", happyDelete.status === 200, happyDelete.text.slice(0, 300));
  check(
    "deletion response does not leak storage or database internals",
    !/password|token|postgres|supabase|bucket/i.test(happyDelete.text),
    happyDelete.text.slice(0, 200),
  );

  const remaining = await pool.query(
    `SELECT
       (SELECT count(*) FROM users WHERE id=$1)::int AS users,
       (SELECT count(*) FROM candidate_skills WHERE user_id=$1)::int AS skills,
       (SELECT count(*) FROM uploaded_resumes WHERE user_id=$1)::int AS resumes,
       (SELECT count(*) FROM applications WHERE user_id=$1)::int AS applications,
       (SELECT count(*) FROM application_documents WHERE application_id='del_happy_app')::int AS documents,
       (SELECT count(*) FROM sessions WHERE user_id=$1)::int AS sessions`,
    [happy.id],
  );
  check(
    "user row and every dependent row are removed by the cascade",
    Object.values(remaining.rows[0]).every((count) => count === 0),
    JSON.stringify(remaining.rows[0]),
  );
  check("owned CV file is removed from storage", !existsSync(storageFile(happyPath)));
  check("owned application document is removed from storage", !existsSync(storageFile(docPath)));
  const afterDelete = await api("GET", "/api/settings/account", undefined, { cookie: happy.cookie });
  check("session is invalidated after deletion", afterDelete.status === 401, String(afterDelete.status));
  const otherRow = await pool.query("SELECT count(*)::int AS n FROM users WHERE id=$1", [other.id]);
  check("other user's row is unaffected", otherRow.rows[0].n === 1);
  check("other user's file is unaffected", existsSync(storageFile(otherPath)));

  const unsafe = await registerDeletionUser("del-unsafe@example.test");
  const unsafeOwnPath = `users/${unsafe.id}/cv/own.pdf`;
  await seedResumeFile(unsafe.id, "del_unsafe_own", unsafeOwnPath);
  await pool.query(
    `INSERT INTO uploaded_resumes (id, user_id, filename, mime_type, size, storage_path)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    ["del_unsafe_foreign", unsafe.id, "foreign.pdf", "application/pdf", 3, otherPath],
  );
  const unsafeDelete = await api("DELETE", "/api/settings/account", undefined, { cookie: unsafe.cookie });
  check("unsafe storage reference fails closed with 503", unsafeDelete.status === 503, unsafeDelete.text.slice(0, 300));
  const unsafeRow = await pool.query("SELECT count(*)::int AS n FROM users WHERE id=$1", [unsafe.id]);
  check("unsafe reference keeps the account", unsafeRow.rows[0].n === 1);
  check(
    "unsafe reference removes no file at all",
    existsSync(storageFile(unsafeOwnPath)) && existsSync(storageFile(otherPath)),
  );

  const broken = await registerDeletionUser("del-broken@example.test");
  const blockedPath = `users/${broken.id}/blocked`;
  // A directory at the storage key makes rmSync throw EISDIR in the app's
  // deleteFile(), without making the harness itself fail while seeding.
  mkdirSync(storageFile(blockedPath), { recursive: true });
  await pool.query(
    `INSERT INTO uploaded_resumes (id, user_id, filename, mime_type, size, storage_path)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    ["del_broken_file", broken.id, "blocked.pdf", "application/pdf", 0, blockedPath],
  );
  const brokenDelete = await api("DELETE", "/api/settings/account", undefined, { cookie: broken.cookie });
  check("storage failure returns 503", brokenDelete.status === 503, brokenDelete.text.slice(0, 300));
  const brokenRow = await pool.query("SELECT count(*)::int AS n FROM users WHERE id=$1", [broken.id]);
  check("storage failure keeps the account", brokenRow.rows[0].n === 1);

  // Reuse the `broken` survivor: a fifth /api/auth/register call from this
  // harness is throttled (5 attempts / 15 min), and no new account is needed
  // to prove that a DB lookup failure is reported as 500 without side effects.
  await pool.query("ALTER TABLE uploaded_resumes RENAME TO uploaded_resumes_e2e_hidden");
  try {
    const dbFailDelete = await api("DELETE", "/api/settings/account", undefined, { cookie: broken.cookie });
    check("database lookup failure returns 500", dbFailDelete.status === 500, dbFailDelete.text.slice(0, 300));
    const dbFailRow = await pool.query("SELECT count(*)::int AS n FROM users WHERE id=$1", [broken.id]);
    check("database lookup failure keeps the account", dbFailRow.rows[0].n === 1);
    const dbFailAccount = await api("GET", "/api/settings/account", undefined, { cookie: broken.cookie });
    check("database lookup failure keeps the session", dbFailAccount.status === 200, String(dbFailAccount.status));
  } finally {
    await pool.query("ALTER TABLE uploaded_resumes_e2e_hidden RENAME TO uploaded_resumes");
  }
  console.log("Session-clear failure after successful deletion is verified in account-cleanup.security.test.ts (unit).");

  const corruptPath = join(maildir, "corrupt-fixtures.json");
  writeFileSync(corruptPath, "{not valid json");
  const originalFixturePath = process.env.E2E_FIXTURE_JOBS;
  // Discovery reads the fixture file per request, but the app process has its own env;
  // simulate provider failure at the AI stub level instead by stopping the stub.
  const stubChild = children[0];
  stubChild.kill("SIGTERM");
  await delay(500);
  const thirdJob = jobsResult.rows.find((row) => row.title === "Platform Engineer") ?? jobsResult.rows[2];
  const aiFallback = await api("POST", `/api/jobs/${thirdJob.id}/tailor`, {}, { cookie });
  check("tailor still works when AI provider is unavailable", aiFallback.status === 200, aiFallback.text.slice(0, 200));
  void corruptPath;
  void originalFixturePath;

  console.log(`\nE2E summary: ${checks - failures}/${checks} checks passed`);
  if (failures > 0) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error("E2E run failed:", error instanceof Error ? error.stack : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    for (const child of children.reverse()) {
      if (!child.killed) child.kill("SIGTERM");
    }
    try {
      rmSync(maildir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
    await delay(250);
  });
