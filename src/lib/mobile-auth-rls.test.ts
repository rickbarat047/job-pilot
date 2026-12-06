import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

/**
 * Opt-in PostgreSQL RLS integration check (JP-ANDROID-NATIVE-003).
 *
 * Runs only against an explicitly provided disposable database on loopback,
 * mirroring `rls-validation.test.ts`. Everything happens inside one
 * transaction that is always rolled back; nothing is left behind.
 */
const databaseUrl = process.env.MOBILE_AUTH_TEST_DATABASE_URL;
const isLoopback = (() => {
  try {
    const host = new URL(databaseUrl ?? "").hostname;
    return ["127.0.0.1", "localhost", "::1", "[::1]"].includes(host);
  } catch {
    return false;
  }
})();
const describeIf = databaseUrl && isLoopback ? describe : describe.skip;

const root = process.cwd();

describeIf("mobile auth PostgreSQL RLS", () => {
  let client: Client;

  beforeAll(async () => {
    client = new Client({ connectionString: databaseUrl });
    await client.connect();
    await client.query("BEGIN");
    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
      END $$;
    `);
    for (const file of ["0001_schema.sql", "0010_mobile_auth.sql", "0011_mobile_auth_rls.sql"]) {
      await client.query(readFileSync(join(root, "supabase", "migrations", file), "utf8"));
    }
    await client.query(
      "INSERT INTO public.users (id, email, password_hash, name) VALUES ('usr_rls_test', 'rls@example.com', 'hash', 'RLS Test')",
    );
    await client.query(
      "INSERT INTO public.mobile_device_sessions (id, user_id, device_name, created_at, last_seen_at) VALUES ('mds_rls_test', 'usr_rls_test', 'Test device', now(), now())",
    );
    await client.query(
      "INSERT INTO public.mobile_tokens (id, session_id, user_id, kind, token_hash, expires_at, created_at) VALUES ('mtk_rls_test', 'mds_rls_test', 'usr_rls_test', 'access', repeat('a', 64), now() + interval '1 hour', now())",
    );
  });

  afterAll(async () => {
    if (!client) return;
    await client.query("ROLLBACK");
    await client.end();
  });

  async function expectDenied(role: "anon" | "authenticated", sql: string) {
    await client.query("SAVEPOINT rls_probe");
    try {
      await client.query(`SET LOCAL ROLE ${role}`);
      await expect(client.query(sql)).rejects.toThrow(/permission denied/i);
    } finally {
      await client.query("ROLLBACK TO SAVEPOINT rls_probe");
    }
  }

  it("enables RLS on both mobile auth tables", async () => {
    const result = await client.query(
      "SELECT relname, relrowsecurity FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relname IN ('mobile_device_sessions', 'mobile_tokens') ORDER BY relname",
    );
    expect(result.rows).toEqual([
      { relname: "mobile_device_sessions", relrowsecurity: true },
      { relname: "mobile_tokens", relrowsecurity: true },
    ]);
  });

  it("denies direct access to anon and authenticated roles", async () => {
    await expectDenied("anon", "SELECT 1 FROM public.mobile_tokens");
    await expectDenied("anon", "SELECT 1 FROM public.mobile_device_sessions");
    await expectDenied("authenticated", "SELECT 1 FROM public.mobile_tokens");
    await expectDenied("authenticated", "SELECT 1 FROM public.mobile_device_sessions");
  });

  it("keeps the application (owner) connection working", async () => {
    const tokens = await client.query("SELECT count(*)::int AS c FROM public.mobile_tokens");
    expect(tokens.rows[0].c).toBe(1);
    const sessions = await client.query("SELECT count(*)::int AS c FROM public.mobile_device_sessions");
    expect(sessions.rows[0].c).toBe(1);
  });

  it("leaves existing web authentication tables usable", async () => {
    const result = await client.query("SELECT count(*)::int AS c FROM public.sessions");
    expect(result.rows[0].c).toBe(0);
    const users = await client.query("SELECT count(*)::int AS c FROM public.users");
    expect(users.rows[0].c).toBe(1);
  });
});
