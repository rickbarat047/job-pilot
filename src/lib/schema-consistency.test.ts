import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("push_subscriptions schema consistency", () => {
  it("has a sequential migration creating push_subscriptions", () => {
    const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/0003_push_subscriptions.sql"), "utf8");
    expect(sql).toMatch(/create table if not exists public\.push_subscriptions/i);
  });

  it("migration includes user_id foreign key with cascade", () => {
    const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/0003_push_subscriptions.sql"), "utf8");
    expect(sql).toMatch(/user_id text not null references public\.users\(id\) on delete cascade/i);
  });

  it("migration includes unique constraint on user_id + endpoint", () => {
    const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/0003_push_subscriptions.sql"), "utf8");
    expect(sql).toMatch(/unique\s*\(\s*user_id\s*,\s*endpoint\s*\)/i);
  });

  it("sqlite schema defines push_subscriptions", () => {
    const sql = readFileSync(resolve(process.cwd(), "src/lib/schema.ts"), "utf8");
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS push_subscriptions/);
  });

  it("bootstrap does not duplicate the push_subscriptions definition (migration is authoritative)", () => {
    const sql = readFileSync(resolve(process.cwd(), "src/lib/bootstrap.ts"), "utf8");
    expect(sql).not.toMatch(/CREATE TABLE IF NOT EXISTS push_subscriptions/);
  });
});

describe("auth_tokens + email_verified_at schema consistency (0006)", () => {
  const migration = readFileSync(
    resolve(process.cwd(), "supabase/migrations/0006_auth_tokens_email_verification.sql"),
    "utf8",
  );
  // Strip SQL line comments so documentation mentions do not trip the checks.
  const sql = migration.replace(/--[^\n]*/g, "");

  it("adds users.email_verified_at and grandfathers existing users", () => {
    expect(sql).toMatch(/alter table public\.users\s+add column if not exists email_verified_at timestamptz/i);
    expect(sql).toMatch(/update public\.users\s+set email_verified_at = created_at\s+where email_verified_at is null/i);
  });

  it("creates auth_tokens with cascade FK, purpose check, and unique token hash", () => {
    expect(sql).toMatch(/create table if not exists public\.auth_tokens/i);
    expect(sql).toMatch(/user_id text not null references public\.users\(id\) on delete cascade/i);
    expect(sql).toMatch(/purpose text not null check \(purpose in \('password_reset', 'email_verify'\)\)/i);
    expect(sql).toMatch(/token_hash text not null unique/i);
    expect(sql).toMatch(/expires_at timestamptz not null/i);
    expect(sql).toMatch(/used_at timestamptz/i);
  });

  it("indexes auth_tokens by user and purpose", () => {
    expect(sql).toMatch(/create index if not exists idx_auth_tokens_user_purpose\s+on public\.auth_tokens \(user_id, purpose\)/i);
  });

  it("enables RLS and revokes anon/authenticated, with no permissive policy", () => {
    expect(sql).toMatch(/alter table public\.auth_tokens enable row level security/i);
    expect(sql).toMatch(/revoke all on public\.auth_tokens from anon, authenticated/i);
    expect(sql).not.toMatch(/create policy/i);
    expect(sql).not.toMatch(/auth\.uid\(\)/i);
    expect(sql).not.toMatch(/force row level security/i);
  });

  it("is additive only: no drops", () => {
    expect(sql).not.toMatch(/drop table/i);
    expect(sql).not.toMatch(/drop column/i);
  });

  it("sqlite schema defines auth_tokens and users.email_verified_at", () => {
    const schema = readFileSync(resolve(process.cwd(), "src/lib/schema.ts"), "utf8");
    expect(schema).toMatch(/CREATE TABLE IF NOT EXISTS auth_tokens/);
    expect(schema).toMatch(/purpose TEXT NOT NULL CHECK \(purpose IN \('password_reset', 'email_verify'\)\)/);
    expect(schema).toMatch(/token_hash TEXT NOT NULL UNIQUE/);
    expect(schema).toMatch(/email_verified_at TEXT/);
    expect(schema).toMatch(/CREATE INDEX IF NOT EXISTS idx_auth_tokens_user_purpose ON auth_tokens\(user_id, purpose\)/);
  });

  it("bootstrap adds email_verified_at idempotently for existing local databases", () => {
    const bootstrap = readFileSync(resolve(process.cwd(), "src/lib/bootstrap.ts"), "utf8");
    expect(bootstrap).toMatch(/ALTER TABLE users ADD COLUMN email_verified_at/);
    expect(bootstrap).toMatch(/UPDATE users SET email_verified_at = created_at WHERE email_verified_at IS NULL/);
  });
});
