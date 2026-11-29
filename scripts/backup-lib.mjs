#!/usr/bin/env node
// Pure helpers for JobPilot PostgreSQL backup and restore verification.
// No credential is ever placed in argv, an error message, or a JSON-serialized
// manifest. Connection details are passed to pg_dump/psql via PG* env vars.

import { accessSync, constants, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export const BACKUP_MAGIC = "PGDMP";
export const MIN_BACKUP_BYTES = 1024;
export const RETENTION_DAYS = 30;

// Tables that must survive a restore for the application to remain functional.
// Mirrors supabase/migrations/0001_schema.sql + 0003_push_subscriptions.sql.
export const REQUIRED_TABLES = Object.freeze([
  "users",
  "sessions",
  "candidate_profiles",
  "candidate_skills",
  "candidate_preferences",
  "uploaded_resumes",
  "jobs",
  "job_matches",
  "applications",
  "automation_tasks",
  "worker_status",
  "app_meta",
  "push_subscriptions",
]);

/**
 * @typedef {object} ConnectionInfo
 * @property {string} host
 * @property {number} port
 * @property {string} user
 * @property {string} password
 * @property {string} database
 * @property {string} sslmode
 */

/**
 * @typedef {object} ParseConnectionOptions
 * @property {string} [nodeEnv]
 */

/**
 * @typedef {object} PgEnv
 * @property {string} PGHOST
 * @property {string} PGPORT
 * @property {string} PGDATABASE
 * @property {string} PGSSLMODE
 * @property {string} [PGSSLROOTCERT]
 * @property {string} [PGUSER]
 * @property {string} [PGPASSWORD]
 */

/**
 * @typedef {object} PgTlsOptions
 * @property {boolean} [sslDisabled]
 * @property {string} [nodeEnv]
 * @property {string} [caCertPath]
 */

/**
 * @typedef {object} PgTlsConfig
 * @property {false | { rejectUnauthorized: boolean, ca?: string }} ssl
 */

/**
 * @typedef {object} BackupArtifact
 * @property {number} sizeBytes
 * @property {string} magic
 */

export class BackupConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = "BackupConfigError";
  }
}

/** Replace credentials in arbitrary text before it is logged. */
export function redactSecrets(text, secrets = []) {
  let output = String(text ?? "");
  for (const secret of secrets) {
    if (secret) output = output.split(String(secret)).join("[REDACTED]");
  }
  output = output.replace(/((?:postgres|postgresql):\/\/)([^/@\s]+)@/g, "$1[REDACTED]@");
  output = output.replace(/([?&](?:password|pass|token|secret)=)[^&\s]+/gi, "$1[REDACTED]");
  return output;
}

const VERIFY_FULL = "verify-full";
// Deliberately generic: never echo a filesystem path, URL or credential here.
const CA_CONFIG_ERROR =
  "Production PostgreSQL TLS requires a readable trusted CA bundle. Set DATABASE_CA_CERT_PATH (or POSTGRES_CA_CERT_PATH) to a CA certificate file; refusing to downgrade TLS.";
const PLAINTEXT_PRODUCTION_ERROR =
  "DATABASE_SSL=false (or sslmode=disable) is not allowed in production; TLS with sslmode=verify-full is required.";

/** @param {string} [nodeEnv] */
export function isProductionEnv(nodeEnv = process.env.NODE_ENV) {
  return String(nodeEnv ?? "").trim().toLowerCase() === "production";
}

/** @param {string} host */
export function isLocalPostgresHost(host) {
  const value = String(host ?? "")
    .trim()
    .toLowerCase()
    .replace(/^\[/, "")
    .replace(/\]$/, "");
  return (
    value === "localhost" ||
    value === "::1" ||
    /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value) ||
    value.endsWith(".localhost")
  );
}

/**
 * Resolve a trusted CA bundle path. Validation failures are reported with one
 * fixed, sanitized message so no path or credential reaches the logs.
 * @param {{ caCertPath?: string, env?: Record<string, string | undefined> }} [options]
 * @returns {string}
 */
export function resolveTrustedCaPath({ caCertPath, env = process.env } = {}) {
  const configured = [caCertPath, env.DATABASE_CA_CERT_PATH, env.POSTGRES_CA_CERT_PATH];
  const candidate = configured.find((value) => typeof value === "string" && value.trim() !== "");
  if (!candidate) throw new BackupConfigError(CA_CONFIG_ERROR);
  try {
    accessSync(candidate, constants.R_OK);
    const stats = statSync(candidate);
    if (!stats.isFile() || stats.size === 0) throw new Error("unusable CA file");
  } catch {
    throw new BackupConfigError(CA_CONFIG_ERROR);
  }
  return candidate;
}

/**
 * Parse and validate a PostgreSQL connection URL. The password is attached as
 * a non-enumerable property so JSON.stringify(parsed) cannot leak it.
 * @param {string} rawUrl
 * @param {string} [envName]
 * @param {ParseConnectionOptions} [options]
 * @returns {ConnectionInfo}
 */
export function parseConnectionUrl(rawUrl, envName = "DATABASE_URL", options = {}) {
  const production = isProductionEnv(options.nodeEnv ?? process.env.NODE_ENV);
  if (typeof rawUrl !== "string" || rawUrl.trim() === "") {
    throw new BackupConfigError(
      `${envName} is required for PostgreSQL backups. SQLite fallback is disabled.`,
    );
  }
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    if (/^postgres(?:ql)?:\/\//i.test(rawUrl.trim())) {
      throw new BackupConfigError(`${envName} must include a host and database.`);
    }
    throw new BackupConfigError(`${envName} must be a PostgreSQL connection URL (postgres:// or postgresql://).`);
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new BackupConfigError(`${envName} must be a PostgreSQL connection URL (postgres:// or postgresql://).`);
  }
  if (!url.hostname) {
    throw new BackupConfigError(`${envName} must include a host.`);
  }
  let database;
  try {
    database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  } catch {
    throw new BackupConfigError(`${envName} contains an invalid database name.`);
  }
  if (!database) {
    throw new BackupConfigError(`${envName} must include a database name.`);
  }
  let user = "";
  let password = "";
  try {
    user = decodeURIComponent(url.username || "");
    password = decodeURIComponent(url.password || "");
  } catch {
    throw new BackupConfigError(`${envName} contains invalid credentials.`);
  }
  const requestedMode = String(url.searchParams.get("sslmode") ?? "")
    .trim()
    .toLowerCase();
  let sslmode;
  if (production) {
    // Production never negotiates down to an unverified connection. The only
    // accepted mode is verify-full; an explicit weaker mode is a hard error.
    if (requestedMode && requestedMode !== VERIFY_FULL) {
      throw new BackupConfigError(
        `sslmode=${requestedMode} is not allowed in production; sslmode=${VERIFY_FULL} is required.`,
      );
    }
    sslmode = VERIFY_FULL;
  } else {
    if (requestedMode === "disable" && !isLocalPostgresHost(url.hostname)) {
      throw new BackupConfigError(
        "sslmode=disable is only permitted for a local database host outside production.",
      );
    }
    sslmode = requestedMode || "require";
  }
  const parsed = {
    host: url.hostname,
    port: url.port ? Number(url.port) : 5432,
    user,
    password,
    database,
    sslmode,
  };
  // Keep JSON.stringify(parsed) safe for logging while allowing callers that
  // need it (buildPgEnv) to read the password explicitly.
  Object.defineProperty(parsed, "password", { enumerable: false, writable: false });
  return parsed;
}

/**
 * Build PG* environment variables so the DSN never appears in argv.
 * @param {ConnectionInfo} conn
 * @param {PgTlsOptions} [options]
 * @returns {PgEnv}
 */
export function buildPgEnv(conn, { sslDisabled = false, nodeEnv, caCertPath } = {}) {
  const production = isProductionEnv(nodeEnv ?? process.env.NODE_ENV);
  if (production && sslDisabled) throw new BackupConfigError(PLAINTEXT_PRODUCTION_ERROR);
  const env = /** @type {PgEnv} */ ({
    PGHOST: conn.host,
    PGPORT: String(conn.port),
    PGDATABASE: conn.database,
    PGSSLMODE: production ? VERIFY_FULL : sslDisabled ? "disable" : conn.sslmode || "require",
  });
  if (production) {
    // Strict libpq TLS: a trusted CA is mandatory and no URL query parameter
    // can override PGSSLMODE because no DSN is passed to pg_dump/psql.
    env.PGSSLROOTCERT = resolveTrustedCaPath({ caCertPath });
  }
  if (conn.user) env.PGUSER = conn.user;
  if (conn.password) env.PGPASSWORD = conn.password;
  return env;
}

/**
 * Build the node-postgres TLS configuration. Production uses certificate-chain
 * and hostname verification with an explicit trusted CA; local disposable
 * databases keep their explicit sslmode=disable opt-in.
 * @param {PgTlsOptions} [options]
 * @returns {PgTlsConfig}
 */
export function buildPgTlsConfig({ sslDisabled = false, nodeEnv, caCertPath } = {}) {
  if (isProductionEnv(nodeEnv ?? process.env.NODE_ENV)) {
    if (sslDisabled) throw new BackupConfigError(PLAINTEXT_PRODUCTION_ERROR);
    const caPath = resolveTrustedCaPath({ caCertPath });
    let ca;
    try {
      ca = readFileSync(caPath, "utf8");
    } catch {
      throw new BackupConfigError(CA_CONFIG_ERROR);
    }
    return { ssl: { rejectUnauthorized: true, ca } };
  }
  return { ssl: sslDisabled ? false : { rejectUnauthorized: false } };
}

/** Detect empty/truncated/corrupt custom-format dumps. */
export function validateBackupArtifact({ sizeBytes, magic, minBytes = MIN_BACKUP_BYTES }) {
  const errors = [];
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    errors.push("backup artifact is empty (0 bytes)");
  } else if (sizeBytes < minBytes) {
    errors.push(`backup artifact is too small (${sizeBytes} bytes)`);
  }
  if (magic !== BACKUP_MAGIC) {
    errors.push(`backup artifact has an invalid format magic (expected ${BACKUP_MAGIC})`);
  }
  return { ok: errors.length === 0, errors };
}

/** Record only non-sensitive metadata about a backup. */
export function buildManifest({
  startedAt,
  finishedAt,
  database,
  filename,
  sizeBytes,
  sha256,
  sourceCounts = {},
  verification = { ok: false, errors: [] },
}) {
  const startMs = Date.parse(startedAt);
  const finishMs = Date.parse(finishedAt);
  return {
    schemaVersion: 1,
    tool: "jobpilot-backup",
    startedAt,
    finishedAt,
    durationMs: Number.isFinite(startMs) && Number.isFinite(finishMs) ? finishMs - startMs : null,
    database,
    format: "custom",
    filename,
    sizeBytes,
    sha256,
    sourceCounts,
    verification: { ok: verification.ok === true, errors: verification.errors || [] },
    verified: verification.ok === true,
  };
}

export function backupExitCode(result) {
  return result && result.ok === true ? 0 : 1;
}

/**
 * Execute a pg_dump backup with injectable side effects so it can be tested.
 * `runCommand` receives {binary, args, env}; `env` holds the credentials.
 */
export async function executeBackup({
  connectionUrl,
  outDir = "./backups",
  stamp,
  startedAt = new Date().toISOString(),
  sourceCounts = {},
  sslDisabled = false,
  nodeEnv = process.env.NODE_ENV,
  runCommand,
  inspectArtifact,
  hashFile,
}) {
  let conn;
  try {
    conn = parseConnectionUrl(connectionUrl, "DATABASE_URL", { nodeEnv });
  } catch (error) {
    return { ok: false, errors: [redactSecrets(error.message)], command: null, manifest: null };
  }

  const filename = `jobpilot-backup-${stamp}.dump`;
  const filePath = join(outDir, filename);
  const args = ["--format=custom", "--no-owner", "--no-acl", `--file=${filePath}`];
  const command = { binary: "pg_dump", args };

  let env;
  try {
    env = buildPgEnv(conn, { sslDisabled, nodeEnv });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, errors: [redactSecrets(message)], command, manifest: null };
  }

  try {
    await runCommand({ ...command, env });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      errors: [`pg_dump failed: ${redactSecrets(message, [conn.password, connectionUrl])}`],
      command,
      manifest: null,
    };
  }

  const artifact = await inspectArtifact({ filePath });
  const validation = validateBackupArtifact(artifact);
  if (!validation.ok) {
    return { ok: false, errors: validation.errors, command, artifact, manifest: null };
  }

  const sha256 = await hashFile({ filePath });
  const manifest = buildManifest({
    startedAt: startedAt || new Date().toISOString(),
    finishedAt: new Date().toISOString(),
    database: conn.database,
    filename,
    sizeBytes: artifact.sizeBytes,
    sha256,
    sourceCounts,
    verification: { ok: true, errors: [] },
  });
  return { ok: true, errors: [], command, artifact, filePath, filename, manifest };
}

/** Select expired backups produced by this script inside the given directory. */
/**
 * @param {Array<{name: string, mtimeMs: number}>} files
 * @returns {string[]}
 */
export function pruneExpiredBackups(files, { nowMs = Date.now(), retentionDays = RETENTION_DAYS } = {}) {
  const cutoff = nowMs - retentionDays * 86400000;
  return files
    .filter(
      (file) =>
        typeof file.name === "string" &&
        file.name.startsWith("jobpilot-backup-") &&
        Number.isFinite(file.mtimeMs) &&
        file.mtimeMs < cutoff,
    )
    .map((file) => file.name);
}

/** pg_restore needs an explicit --dbname even when PGDATABASE is set. */
/** @returns {string[]} */
export function buildRestoreArgs({ database, file }) {
  return ["--exit-on-error", "--no-owner", "--no-acl", "--dbname", database, file];
}

/** Refuse to restore into production or an unconfirmed target. */
export function assertSafeRestoreTarget({ sourceUrl, targetUrl, nodeEnv, explicitOptIn }) {
  if (!explicitOptIn) {
    throw new BackupConfigError("Restore verification requires explicit opt-in (RESTORE_VERIFY=1).");
  }
  if (nodeEnv === "production") {
    throw new BackupConfigError("Restore verification is forbidden when NODE_ENV=production.");
  }
  const source = parseConnectionUrl(sourceUrl, "DATABASE_URL", { nodeEnv });
  const target = parseConnectionUrl(targetUrl, "RESTORE_VERIFY_URL", { nodeEnv });
  const sameDatabase =
    source.host.toLowerCase() === target.host.toLowerCase() &&
    source.port === target.port &&
    source.database === target.database;
  if (sameDatabase) {
    throw new BackupConfigError("Restore target is the same database as the backup source; refusing.");
  }
  if (/prod/i.test(target.database)) {
    throw new BackupConfigError("Restore target database name suggests production; refusing.");
  }
  return target;
}

/** Verify restored schema, data counts and migration-added objects. */
/**
 * @param {{tableNames: readonly string[], counts: Record<string, number | null>, expectedCounts: Record<string, number>, migrationTables?: string[]}} args
 */
export function evaluateRestoreVerification({ tableNames, counts, expectedCounts, migrationTables = [] }) {
  const errors = [];
  const checks = [];
  const present = new Set(tableNames || []);

  for (const table of REQUIRED_TABLES) {
    if (!present.has(table)) errors.push(`Essential table "${table}" is missing after restore.`);
    else checks.push(`table:${table}`);
  }
  for (const table of migrationTables) {
    if (!present.has(table)) errors.push(`Migration table "${table}" is missing after restore.`);
    else checks.push(`migration:${table}`);
  }
  for (const [table, expected] of Object.entries(expectedCounts || {})) {
    const actual = counts?.[table];
    if (actual !== expected) {
      errors.push(`Data count mismatch for ${table}: expected ${expected}, got ${actual}.`);
    } else {
      checks.push(`count:${table}=${expected}`);
    }
  }
  return { ok: errors.length === 0, errors, checks };
}
