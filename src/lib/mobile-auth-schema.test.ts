import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const sqliteSchema = readFileSync(join(root, "src/lib/schema.ts"), "utf8");
const pgMigration = readFileSync(join(root, "supabase/migrations/0010_mobile_auth.sql"), "utf8");
const rlsMigration = readFileSync(join(root, "supabase/migrations/0011_mobile_auth_rls.sql"), "utf8");

describe("mobile auth schema compatibility", () => {
  it.each(["mobile_device_sessions", "mobile_tokens"])("defines %s for SQLite and PostgreSQL", (table) => {
    expect(sqliteSchema).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    expect(pgMigration).toContain(`create table if not exists public.${table}`);
    expect(rlsMigration).toContain(`alter table if exists public.${table} enable row level security`);
    expect(rlsMigration).toContain(`revoke all on public.${table} from anon, authenticated`);
  });

  it("keeps the token columns required for rotation and reuse detection", () => {
    for (const column of ["token_hash", "expires_at", "revoked_at", "replaced_by", "session_id", "user_id"]) {
      expect(sqliteSchema).toContain(column);
      expect(pgMigration).toContain(column);
    }
    expect(pgMigration).toContain("kind in ('access', 'refresh')");
    expect(pgMigration).toContain("token_hash text not null unique");
  });

  it("cascades from users and device sessions", () => {
    expect(pgMigration).toContain("references public.users(id) on delete cascade");
    expect(pgMigration).toContain("references public.mobile_device_sessions(id) on delete cascade");
  });
});
