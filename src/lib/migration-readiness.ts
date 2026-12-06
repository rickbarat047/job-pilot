/**
 * Fail-closed, testable prerequisite checks for the versioned Supabase
 * migrations applied by scripts/setup-supabase.js.
 *
 * Every check is read-only: it inspects the catalog and never creates a role,
 * schema or auth.uid() stand-in. Missing prerequisites are reported with
 * sanitized, actionable messages that contain no connection details.
 */

/** Minimal result shape needed from node-postgres for catalog lookups. */
export interface PgResultLike {
  rows?: readonly unknown[];
}

/** Minimal client surface so the checks can be unit tested with a mock. */
export interface PgQueryable {
  query(sql: string, params?: readonly unknown[]): Promise<PgResultLike>;
}

export interface ReadinessQuery {
  /** Stable identifier used in errors and tests. */
  label: string;
  /** Read-only SQL (SELECT only). */
  sql: string;
  /** Bound parameters; identifiers are never interpolated into SQL. */
  params: readonly string[];
}

const ROLE_SQL = "select 1 as present from pg_roles where rolname = $1";
const SCHEMA_SQL = "select 1 as present from pg_namespace where nspname = $1";
// A callable auth.uid() is a zero-argument function (prokind 'f'), not a
// relation, aggregate or a same-named object in another schema. The function is
// never executed: only the catalog is inspected.
const AUTH_UID_SQL = [
  "select 1 as present",
  "from pg_proc p",
  "join pg_namespace n on n.oid = p.pronamespace",
  "where n.nspname = 'auth' and p.proname = 'uid' and p.prokind = 'f'",
  "and pg_get_function_identity_arguments(p.oid) = ''",
].join(" ");
const RELATION_SQL = "select 1 as present where to_regclass($1) is not null";

const AUTH_QUERIES: ReadinessQuery[] = [
  { label: "role:anon", sql: ROLE_SQL, params: ["anon"] },
  { label: "role:authenticated", sql: ROLE_SQL, params: ["authenticated"] },
  { label: "schema:auth", sql: SCHEMA_SQL, params: ["auth"] },
  { label: "function:auth.uid()", sql: AUTH_UID_SQL, params: [] },
];

function relation(label: string, table: string): ReadinessQuery {
  return { label, sql: RELATION_SQL, params: [`public.${table}`] };
}

const HARDENING_QUERIES: ReadinessQuery[] = [
  ...AUTH_QUERIES.slice(0, 2),
  relation("relation:public.users", "users"),
  relation("relation:public.company_career_pages", "company_career_pages"),
  relation("relation:public.worker_status", "worker_status"),
  relation("relation:public.app_meta", "app_meta"),
  relation("relation:public.companies", "companies"),
];

const CONTACTS_QUERIES: ReadinessQuery[] = [
  ...AUTH_QUERIES.slice(0, 2),
  relation("relation:public.company_contacts", "company_contacts"),
];

const DESCRIPTIONS: Record<string, string> = {
  "role:anon": "Supabase role 'anon' is missing",
  "role:authenticated": "Supabase role 'authenticated' is missing",
  "schema:auth": "Supabase auth schema is missing",
  "function:auth.uid()": "callable auth.uid() function is missing",
  "relation:public.users": "required relation public.users is missing",
  "relation:public.company_career_pages": "required relation public.company_career_pages is missing",
  "relation:public.worker_status": "required relation public.worker_status is missing",
  "relation:public.app_meta": "required relation public.app_meta is missing",
  "relation:public.companies": "required relation public.companies is missing",
  "relation:public.company_contacts": "required relation public.company_contacts is missing",
  "relation:public.automation_tasks": "required relation public.automation_tasks is missing",
};

function describe(label: string): string {
  return DESCRIPTIONS[label] ?? `required prerequisite ${label} is missing`;
}

/** Read-only catalog queries that must pass before a migration is applied. */
export function queriesForMigration(migration: string): ReadinessQuery[] {
  switch (migration) {
    case "0002_rls.sql":
    case "0004_push_subscriptions_rls.sql":
      return [...AUTH_QUERIES];
    case "0005_rls_hardening.sql":
      return [...HARDENING_QUERIES];
    case "0006_worker_dispatch_outbox.sql":
      return [relation("relation:public.automation_tasks", "automation_tasks")];
    case "0007_company_contacts_rls.sql":
      return [...CONTACTS_QUERIES];
    default:
      // 0001 creates the base tables; 0003 creates its own table. Neither has
      // external prerequisites.
      return [];
  }
}

/** Labels of prerequisites whose catalog lookup returned no row. */
export function missingPrerequisites(
  migration: string,
  present: Record<string, boolean>,
): string[] {
  return queriesForMigration(migration)
    .filter((query) => present[query.label] !== true)
    .map((query) => query.label);
}

export class MigrationReadinessError extends Error {
  readonly migration: string;
  readonly missing: string[];

  constructor(migration: string, missing: string[]) {
    super(
      `Migration preflight failed for ${migration}: ${missing.map(describe).join("; ")}. ` +
        "Provision the missing Supabase prerequisites on the target database and retry. " +
        "No roles, schemas or auth functions were created by this check.",
    );
    this.name = "MigrationReadinessError";
    this.migration = migration;
    this.missing = missing;
  }
}

export interface ReadinessResult {
  ok: true;
  migration: string;
  checked: string[];
}

/** Verify all prerequisites for one migration, or throw a sanitized error. */
export async function verifyMigrationPrerequisites(
  client: PgQueryable,
  migration: string,
): Promise<ReadinessResult> {
  const queries = queriesForMigration(migration);
  const present: Record<string, boolean> = {};
  for (const query of queries) {
    const result = await client.query(query.sql, query.params);
    present[query.label] = Array.isArray(result?.rows) && result.rows.length > 0;
  }
  const missing = missingPrerequisites(migration, present);
  if (missing.length > 0) throw new MigrationReadinessError(migration, missing);
  return { ok: true, migration, checked: queries.map((query) => query.label) };
}
