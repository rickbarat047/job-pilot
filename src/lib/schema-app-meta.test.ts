import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { SCHEMA_SQL } from "./schema";

describe("fresh SQLite bootstrap app_meta parity", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    // A brand-new in-memory database: bootstrap must not depend on an
    // existing db file or on any previously applied migration.
    db = new DatabaseSync(":memory:");
    db.exec(SCHEMA_SQL);
  });

  afterEach(() => {
    db.close();
  });

  it("creates app_meta with the key/value columns from migration 0001", () => {
    const columns = db.prepare("PRAGMA table_info(app_meta)").all().map((c) => ({
      name: c.name,
      type: c.type,
      notnull: c.notnull,
      dflt_value: c.dflt_value,
      pk: c.pk,
    }));

    expect(columns).toEqual([
      { name: "key", type: "TEXT", notnull: 0, dflt_value: null, pk: 1 },
      { name: "value", type: "TEXT", notnull: 1, dflt_value: null, pk: 0 },
    ]);
  });

  it("inserts, reads, updates and deletes a synthetic app_meta row", () => {
    db.prepare("INSERT INTO app_meta (key, value) VALUES (?, ?)").run("jp033_synthetic_key", "first-value");

    expect(db.prepare("SELECT value FROM app_meta WHERE key = ?").get("jp033_synthetic_key")).toEqual({
      value: "first-value",
    });

    db.prepare("UPDATE app_meta SET value = ? WHERE key = ?").run("second-value", "jp033_synthetic_key");

    expect(db.prepare("SELECT value FROM app_meta WHERE key = ?").get("jp033_synthetic_key")).toEqual({
      value: "second-value",
    });

    db.prepare("DELETE FROM app_meta WHERE key = ?").run("jp033_synthetic_key");

    expect(db.prepare("SELECT COUNT(*) AS n FROM app_meta WHERE key = ?").get("jp033_synthetic_key")).toEqual({ n: 0 });
  });

  it("enforces the primary key and value NOT NULL constraints", () => {
    db.prepare("INSERT INTO app_meta (key, value) VALUES (?, ?)").run("jp033_dup_key", "first-value");

    expect(() =>
      db.prepare("INSERT INTO app_meta (key, value) VALUES (?, ?)").run("jp033_dup_key", "second-value"),
    ).toThrow(/UNIQUE|PRIMARY KEY/i);
    expect(() =>
      db.prepare("INSERT INTO app_meta (key, value) VALUES (?, NULL)").run("jp033_null_key"),
    ).toThrow(/NOT NULL/i);
  });
});
