import { describe, it, expect } from "vitest";
import { affectedRows } from "@/lib/db";

describe("affectedRows helper", () => {
  it("returns rowCount for PostgreSQL-style result", () => {
    expect(affectedRows({ rowCount: 1 })).toBe(1);
    expect(affectedRows({ rowCount: 0 })).toBe(0);
    expect(affectedRows({ rowCount: 42 })).toBe(42);
  });

  it("returns changes for SQLite-style result", () => {
    expect(affectedRows({ changes: 1 })).toBe(1);
    expect(affectedRows({ changes: 0 })).toBe(0);
    expect(affectedRows({ changes: 5 })).toBe(5);
  });

  it("returns 0 for undefined/null/non-object result", () => {
    expect(affectedRows(undefined)).toBe(0);
    expect(affectedRows(null)).toBe(0);
    expect(affectedRows("not-an-object")).toBe(0);
    expect(affectedRows(42)).toBe(0);
    expect(affectedRows([1, 2, 3])).toBe(0);
  });

  it("prefers changes (SQLite) over rowCount when both present", () => {
    expect(affectedRows({ rowCount: 3, changes: 5 })).toBe(5);
  });
});
