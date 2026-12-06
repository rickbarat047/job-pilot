import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  MigrationReadinessError,
  queriesForMigration,
  verifyMigrationPrerequisites,
  type PgQueryable,
} from "./migration-readiness";

const root = process.cwd();
const read = (file: string) => readFileSync(join(root, file), "utf8");

const MIGRATIONS = [
  "0001_schema.sql",
  "0002_rls.sql",
  "0003_push_subscriptions.sql",
  "0004_push_subscriptions_rls.sql",
  "0005_rls_hardening.sql",
  "0006_worker_dispatch_outbox.sql",
  "0007_company_contacts_rls.sql",
] as const;
type Migration = (typeof MIGRATIONS)[number];

interface QueryCall {
  sql: string;
  params: readonly unknown[];
}

function mockPg(migration: Migration, present: Record<string, boolean>) {
  const calls: QueryCall[] = [];
  const labels = new Map(
    queriesForMigration(migration).map((query) => [
      `${query.sql}\u0000${query.params.join("\u0000")}`,
      query.label,
    ]),
  );
  const client: PgQueryable = {
    async query(sql: string, params: readonly unknown[] = []) {
      calls.push({ sql, params });
      const label = labels.get(`${sql}\u0000${params.join("\u0000")}`);
      if (!label) throw new Error(`unexpected readiness query: ${sql}`);
      return { rows: present[label] ? [{ present: 1 }] : [] };
    },
  };
  return { client, calls };
}

const ALL_PRESENT: Record<string, boolean> = Object.fromEntries(
  [
    "0002_rls.sql",
    "0004_push_subscriptions_rls.sql",
    "0005_rls_hardening.sql",
    "0006_worker_dispatch_outbox.sql",
    "0007_company_contacts_rls.sql",
  ]
    .flatMap((migration) => queriesForMigration(migration).map((query) => [query.label, true])),
);

function withMissing(label: string): Record<string, boolean> {
  return { ...ALL_PRESENT, [label]: false };
}

async function expectMissing(migration: Migration, label: string, namePattern: RegExp) {
  const { client, calls } = mockPg(migration, withMissing(label));
  let caught: unknown;
  try {
    await verifyMigrationPrerequisites(client, migration);
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(MigrationReadinessError);
  expect(caught).toBeTruthy();
  const error = caught as MigrationReadinessError;
  expect(error.migration).toBe(migration);
  expect(error.missing).toContain(label);
  expect(error.message).toMatch(namePattern);
  expect(error.message).toContain(migration);
  expect(calls.every((call) => /^\s*select\b/i.test(call.sql))).toBe(true);
  return error;
}

describe("setup-supabase migration readiness preflight", () => {
  it("fails closed when the anon role is missing before 0002", async () => {
    await expectMissing("0002_rls.sql", "role:anon", /anon/i);
  });

  it("fails closed when the authenticated role is missing before 0002", async () => {
    await expectMissing("0002_rls.sql", "role:authenticated", /authenticated/i);
  });

  it("fails closed when the auth schema is missing before 0004", async () => {
    await expectMissing("0004_push_subscriptions_rls.sql", "schema:auth", /auth schema/i);
  });

  it("fails closed when auth.uid() is missing before 0004", async () => {
    await expectMissing("0004_push_subscriptions_rls.sql", "function:auth.uid()", /auth\.uid\(\)/i);
  });

  it("fails closed when public.companies is missing before 0005", async () => {
    await expectMissing("0005_rls_hardening.sql", "relation:public.companies", /companies/i);
  });

  it("fails closed when public.users is missing before 0005", async () => {
    await expectMissing("0005_rls_hardening.sql", "relation:public.users", /users/i);
  });

  it("fails closed when public.company_career_pages is missing before 0005", async () => {
    await expectMissing("0005_rls_hardening.sql", "relation:public.company_career_pages", /company_career_pages/i);
  });

  it("fails closed when public.worker_status is missing before 0005", async () => {
    await expectMissing("0005_rls_hardening.sql", "relation:public.worker_status", /worker_status/i);
  });

  it("fails closed when public.app_meta is missing before 0005", async () => {
    await expectMissing("0005_rls_hardening.sql", "relation:public.app_meta", /app_meta/i);
  });

  it("allows company_reviews to be absent before 0005 because 0005 creates it", async () => {
    const { client, calls } = mockPg("0005_rls_hardening.sql", withMissing("relation:public.company_reviews"));
    await expect(verifyMigrationPrerequisites(client, "0005_rls_hardening.sql")).resolves.toMatchObject({ ok: true });
    expect(calls.some((call) => /company_reviews/i.test(call.sql))).toBe(false);
  });

  it("fails closed when automation_tasks is missing before 0006", async () => {
    await expectMissing("0006_worker_dispatch_outbox.sql", "relation:public.automation_tasks", /automation_tasks/i);
  });

  it("fails closed when the anon role is missing before 0007", async () => {
    await expectMissing("0007_company_contacts_rls.sql", "role:anon", /anon/i);
  });

  it("fails closed when the authenticated role is missing before 0007", async () => {
    await expectMissing("0007_company_contacts_rls.sql", "role:authenticated", /authenticated/i);
  });

  it("fails closed when public.company_contacts is missing before 0007", async () => {
    await expectMissing("0007_company_contacts_rls.sql", "relation:public.company_contacts", /company_contacts/i);
  });

  it("passes every migration when the full prerequisite fixture is present", async () => {
    for (const migration of MIGRATIONS) {
      const { client, calls } = mockPg(migration, ALL_PRESENT);
      await expect(verifyMigrationPrerequisites(client, migration)).resolves.toMatchObject({
        ok: true,
        migration,
      });
      expect(calls).toHaveLength(queriesForMigration(migration).length);
    }
    expect(queriesForMigration("0001_schema.sql")).toHaveLength(0);
    expect(queriesForMigration("0003_push_subscriptions.sql")).toHaveLength(0);
  });

  it("checks prerequisites before applying each migration in setup-supabase.js", () => {
    const setup = read("scripts/setup-supabase.js");
    const check = setup.indexOf("verifyMigrationPrerequisites");
    const apply = setup.indexOf("await client.query(sql)");
    expect(check).toBeGreaterThan(-1);
    expect(apply).toBeGreaterThan(check);
    expect(setup).toMatch(/for\s*\(const file of MIGRATIONS\)/);
  });

  it("never fabricates roles, schemas or auth.uid() in readiness checks or setup", () => {
    const allQueries = MIGRATIONS.flatMap((migration) => queriesForMigration(migration));
    expect(allQueries.length).toBeGreaterThan(0);
    for (const query of allQueries) {
      expect(query.sql).not.toMatch(/\b(create|grant|alter|drop)\b/i);
    }
    const setup = read("scripts/setup-supabase.js");
    expect(setup).not.toMatch(/create\s+(or\s+replace\s+)?function/i);
    expect(setup).not.toMatch(/create\s+role/i);
    expect(setup).not.toMatch(/create\s+schema\s+if\s+not\s+exists\s+auth/i);
  });

  it("keeps failure messages sanitized (no URLs, credentials or certificate content)", async () => {
    const error = await expectMissing("0002_rls.sql", "role:anon", /anon/i);
    expect(error.message).not.toMatch(/postgres(?:ql)?:\/\//i);
    expect(error.message).not.toMatch(/BEGIN CERTIFICATE|password\s*=/i);
    const setup = read("scripts/setup-supabase.js");
    expect(setup).toMatch(/redact\(/);
    expect(setup).not.toMatch(/console\.(log|error)\([^)]*(databaseUrl|conn\.password)/);
  });

  it("checks the specific prerequisites each dependent migration needs", () => {
    expect(queriesForMigration("0002_rls.sql").map((query) => query.label)).toEqual([
      "role:anon",
      "role:authenticated",
      "schema:auth",
      "function:auth.uid()",
    ]);
    expect(queriesForMigration("0005_rls_hardening.sql").map((query) => query.label)).toEqual([
      "role:anon",
      "role:authenticated",
      "relation:public.users",
      "relation:public.company_career_pages",
      "relation:public.worker_status",
      "relation:public.app_meta",
      "relation:public.companies",
    ]);
    expect(queriesForMigration("0006_worker_dispatch_outbox.sql").map((query) => query.label)).toEqual([
      "relation:public.automation_tasks",
    ]);
    expect(queriesForMigration("0007_company_contacts_rls.sql").map((query) => query.label)).toEqual([
      "role:anon",
      "role:authenticated",
      "relation:public.company_contacts",
    ]);
  });
});

function columnsOf(sql: string, table: string): string[] {
  const match = sql.match(
    new RegExp(`create\\s+table\\s+if\\s+not\\s+exists\\s+(?:public\\.)?${table}\\s*\\(([\\s\\S]*?)\\n\\s*\\);`, "i"),
  );
  if (!match) return [];
  return match[1]
    .split("\n")
    .map((line) => line.trim().replace(/,$/, ""))
    .filter((line) => line !== "" && !/^(unique|check|constraint|primary|foreign)\b/i.test(line))
    .map((line) => line.split(/\s+/)[0].replace(/"/g, "").toLowerCase());
}

describe("self-contained 0005 company_reviews migration", () => {
  it("creates company_reviews before enabling RLS and revoking privileges, idempotently", () => {
    const sql = read("supabase/migrations/0005_rls_hardening.sql");
    const create = sql.search(/create\s+table\s+if\s+not\s+exists\s+public\.company_reviews/i);
    const rls = sql.search(/alter\s+table\s+public\.users\s+enable\s+row\s+level\s+security/i);
    const revoke = sql.search(/revoke\s+all\s+on\s+public\.company_reviews\s+from\s+anon,\s*authenticated/i);
    expect(create).toBeGreaterThanOrEqual(0);
    expect(rls).toBeGreaterThan(create);
    expect(revoke).toBeGreaterThan(create);
    expect(sql).toMatch(/create index if not exists idx_company_reviews_company on public\.company_reviews\(company_id\)/i);
    expect(sql).not.toMatch(/create\s+policy/i);
    expect(sql).toMatch(/revoke\s+all\s+on\s+public\.users\s+from\s+anon,\s*authenticated/i);
  });

  it("matches the SQLite schema definition column for column", () => {
    const pgColumns = columnsOf(read("supabase/migrations/0005_rls_hardening.sql"), "company_reviews");
    const sqliteColumns = columnsOf(read("src/lib/schema.ts"), "company_reviews");
    expect(pgColumns).toEqual(sqliteColumns);
    expect(pgColumns).toEqual([
      "id",
      "company_id",
      "user_id",
      "rating",
      "title",
      "comment",
      "pros",
      "cons",
      "would_recommend",
      "created_at",
      "updated_at",
    ]);
    const sql = read("supabase/migrations/0005_rls_hardening.sql");
    expect(sql).toMatch(/check\s*\(\s*rating\s*>=\s*1\s+and\s+rating\s*<=\s*5\s*\)/i);
    expect(sql).toMatch(/unique\s*\(\s*user_id\s*,\s*company_id\s*\)/i);
  });
});

describe("E2E workflow uses versioned migrations only", () => {
  it("contains no manual company_reviews DDL", () => {
    const e2e = read(".github/workflows/e2e.yml");
    expect(e2e).not.toMatch(/create\s+table[^;]*company_reviews/is);
    expect(e2e).not.toMatch(/idx_company_reviews_company/i);
  });

  it("keeps Supabase-compatible local fixtures, ordered migrations and both assertions", () => {
    const e2e = read(".github/workflows/e2e.yml");
    expect(e2e).toMatch(/create role anon nologin/i);
    expect(e2e).toMatch(/create role authenticated nologin/i);
    expect(e2e).toMatch(/create schema if not exists auth/i);
    expect(e2e).toMatch(/create or replace function auth\.uid\(\)/i);
    const positions = MIGRATIONS.map((migration) => e2e.indexOf(`supabase/migrations/${migration}`));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(e2e).toMatch(/worker_dispatch_outbox is missing/i);
    expect(e2e).toMatch(/rls-validation\.test\.ts/);
  });
});

describe("setup-supabase TLS behaviour is preserved", () => {
  it("uses the strict TLS helper and never embeds a connection string", () => {
    const setup = read("scripts/setup-supabase.js");
    expect(setup).toMatch(/buildPgTlsConfig/);
    expect(setup).toMatch(/ssl:\s*tls\.ssl/);
    expect(setup).not.toMatch(/connectionString\s*:/);
    expect(setup).not.toMatch(/rejectUnauthorized:\s*false/);
  });
});

describe("fresh migration chain ordering", () => {
  it("does not create company_reviews in 0001 and creates it in 0005 before RLS/revokes", () => {
    const schema = read("supabase/migrations/0001_schema.sql");
    expect(schema).not.toMatch(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?company_reviews/i);
    const hardening = read("supabase/migrations/0005_rls_hardening.sql");
    const create = hardening.search(/create\s+table\s+if\s+not\s+exists\s+public\.company_reviews/i);
    const rls = hardening.search(/alter\s+table\s+public\.company_reviews\s+enable\s+row\s+level\s+security/i);
    const revoke = hardening.search(/revoke\s+all\s+on\s+public\.company_reviews/i);
    expect(create).toBeGreaterThanOrEqual(0);
    expect(rls).toBeGreaterThan(create);
    expect(revoke).toBeGreaterThan(create);
  });
});
