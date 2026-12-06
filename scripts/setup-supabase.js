const fs = require("fs");
const path = require("path");
const { Client } = require("pg");

const MIGRATIONS = [
  "0001_schema.sql",
  "0002_rls.sql",
  "0003_push_subscriptions.sql",
  "0004_push_subscriptions_rls.sql",
  "0005_rls_hardening.sql",
  "0006_worker_dispatch_outbox.sql",
  "0007_company_contacts_rls.sql",
];

// Fallback redactor until the shared helper is loaded (it never sees a secret).
let redact = (text) => String(text ?? "");

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required");
  // Shared strict TLS helper. Production requires rejectUnauthorized plus an
  // explicit trusted CA; local disposable databases keep sslmode=disable.
  const helpers = await import("./backup-lib.mjs");
  redact = helpers.redactSecrets;
  // Read-only, fail-closed prerequisite checks (no fake roles or auth.uid()).
  const { verifyMigrationPrerequisites } = await import("../src/lib/migration-readiness.ts");
  const conn = helpers.parseConnectionUrl(databaseUrl);
  const tls = helpers.buildPgTlsConfig({
    sslDisabled: process.env.DATABASE_SSL === "false" || conn.sslmode === "disable",
  });
  // Pass explicit parts rather than a connectionString so URL query parameters
  // cannot downgrade TLS after configuration is built.
  const client = new Client({
    host: conn.host,
    port: conn.port,
    database: conn.database,
    user: conn.user,
    password: conn.password,
    ssl: tls.ssl,
  });
  await client.connect();
  console.log("Connected to Postgres");
  await client.query("CREATE SCHEMA IF NOT EXISTS public;");
  await client.query("GRANT ALL ON SCHEMA public TO postgres;");
  console.log("Ensured public schema (no broad PUBLIC grant)");
  for (const file of MIGRATIONS) {
    // Fail closed before each dependent migration. Errors are sanitized and
    // name the missing prerequisites; nothing is created as a stand-in.
    await verifyMigrationPrerequisites(client, file);
    const sql = fs.readFileSync(path.join("supabase", "migrations", file), "utf8");
    await client.query(sql);
    console.log(`Applied ${file}`);
  }
  await client.end();

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || "jobpilot";
  if (url && key) {
    const response = await fetch(`${url}/storage/v1/bucket`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ id: bucket, name: bucket, public: false }),
    });
    const body = await response.text();
    if (response.ok) console.log(`Created private storage bucket: ${bucket}`);
    else if (response.status === 409 || body.includes("already exists") || body.includes("Duplicate"))
      console.log(`Storage bucket already exists: ${bucket}`);
    else throw new Error(`Bucket creation failed: ${response.status}`);
  }
}

main().catch((error) => {
  console.error(redact(error instanceof Error ? error.message : String(error), [process.env.DATABASE_URL]));
  process.exit(1);
});
