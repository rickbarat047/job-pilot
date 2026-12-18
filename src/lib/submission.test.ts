import { beforeAll, describe, expect, it } from "vitest";

// Real in-memory SQLite: these tests prove the conditional-UPDATE claim
// semantics against an actual database, not mocks. Env must be set before
// the db module is first imported.
process.env.DATABASE_PATH = ":memory:";
delete process.env.DATABASE_URL;
delete process.env.POSTGRES_URL;

type Db = typeof import("./db");
type Submission = typeof import("./submission");
let db: Db;
let submission: Submission;

const NOW = "2026-12-18T00:00:00.000Z";

async function seedApplication(id: string, state: string) {
  await db.run(
    "INSERT INTO applications (id, user_id, job_id, state, approval_required, last_event_at, duplicate_key, created_at, updated_at) VALUES (?, 'user-1', 'job-1', ?, 1, ?, ?, ?, ?)",
    [id, state, NOW, `dup-${id}`, NOW, NOW],
  );
}

async function stateOf(id: string): Promise<string> {
  const row = await db.get<{ state: string }>("SELECT state FROM applications WHERE id = ?", [id]);
  return String(row?.state);
}

async function eventCount(id: string, eventType: string): Promise<number> {
  const row = await db.get<{ c: number }>(
    "SELECT COUNT(*) as c FROM application_events WHERE application_id = ? AND event_type = ?",
    [id, eventType],
  );
  return Number(row?.c ?? 0);
}

beforeAll(async () => {
  db = await import("./db");
  submission = await import("./submission");
  await db.run(
    "INSERT INTO users (id, email, password_hash, name, created_at, updated_at) VALUES ('user-1', 'rick@example.com', 'hash', 'Rick', ?, ?)",
    [NOW, NOW],
  );
  await db.run(
    "INSERT INTO jobs (id, title, company_name, application_url, source, source_job_id, last_verified_at, fingerprint, created_at, updated_at) VALUES ('job-1', 'Engineer', 'Acme', 'https://example.com/apply', 'test', 'src-1', ?, 'fp-1', ?, ?)",
    [NOW, NOW, NOW],
  );
});

describe("claimApprovedApplication (exactly-once submission claim)", () => {
  it("lets exactly one of two concurrent submits win the claim", async () => {
    await seedApplication("app-concurrent", "Approved");
    const results = await Promise.all([
      submission.claimApprovedApplication("user-1", "app-concurrent", "email"),
      submission.claimApprovedApplication("user-1", "app-concurrent", "email"),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await stateOf("app-concurrent")).toBe("Applying");
    expect(await eventCount("app-concurrent", "application.submission_claimed")).toBe(1);
  });

  it("rejects a claim from a non-Approved state without changing it", async () => {
    await seedApplication("app-draft", "Draft Ready");
    expect(await submission.claimApprovedApplication("user-1", "app-draft", "browser")).toBe(false);
    expect(await stateOf("app-draft")).toBe("Draft Ready");
    expect(await eventCount("app-draft", "application.submission_claimed")).toBe(0);
  });

  it("does not let another user claim the application", async () => {
    await seedApplication("app-owner", "Approved");
    expect(await submission.claimApprovedApplication("someone-else", "app-owner", "email")).toBe(false);
    expect(await stateOf("app-owner")).toBe("Approved");
  });
});

describe("transitionClaimedApplication (truthful outcomes after claim)", () => {
  it("lands a failed attempt in Application Failed, once", async () => {
    await seedApplication("app-fail", "Approved");
    expect(await submission.claimApprovedApplication("user-1", "app-fail", "email")).toBe(true);
    expect(
      await submission.transitionClaimedApplication("user-1", "app-fail", "Application Failed", "application.failed", { error: "SMTP down" }),
    ).toBe(true);
    expect(await stateOf("app-fail")).toBe("Application Failed");
    // A second transition out of Applying must not overwrite the outcome.
    expect(
      await submission.transitionClaimedApplication("user-1", "app-fail", "Applied", "application.submitted_email", {}),
    ).toBe(false);
    expect(await stateOf("app-fail")).toBe("Application Failed");
  });

  it("returns a demo/blocked attempt to Approved instead of failing or faking success", async () => {
    await seedApplication("app-demo", "Approved");
    expect(await submission.claimApprovedApplication("user-1", "app-demo", "email")).toBe(true);
    expect(
      await submission.transitionClaimedApplication("user-1", "app-demo", "Approved", "application.submission_blocked", { status: "simulated" }),
    ).toBe(true);
    expect(await stateOf("app-demo")).toBe("Approved");
    // And it can be claimed again for a real attempt afterwards.
    expect(await submission.claimApprovedApplication("user-1", "app-demo", "email")).toBe(true);
    expect(
      await submission.transitionClaimedApplication("user-1", "app-demo", "Applied", "application.submitted_email", { messageId: "m-1" }),
    ).toBe(true);
    expect(await stateOf("app-demo")).toBe("Applied");
  });
});

describe("approveApplication (atomic approval)", () => {
  it("lets exactly one concurrent approve win and events once", async () => {
    await seedApplication("app-approve", "Draft Ready");
    const results = await Promise.all([
      submission.approveApplication("user-1", "app-approve", "Draft Ready"),
      submission.approveApplication("user-1", "app-approve", "Draft Ready"),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await stateOf("app-approve")).toBe("Approved");
    expect(await eventCount("app-approve", "application.approved")).toBe(1);
  });
});
