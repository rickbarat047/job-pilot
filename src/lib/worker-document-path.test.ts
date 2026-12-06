import { describe, it, expect } from "vitest";
import { validateStorageKey } from "./storage";

describe("worker document path containment", () => {
  it("accepts a normal valid relative PDF path", () => {
    const result = validateStorageKey("users/user-1/cv/abc-123.pdf");
    expect(result.ok).toBe(true);
    expect(result.key).toBe("users/user-1/cv/abc-123.pdf");
  });

  it("accepts a normal valid relative DOCX path", () => {
    const result = validateStorageKey("users/user-1/cv/abc-123.docx");
    expect(result.ok).toBe(true);
    expect(result.key).toBe("users/user-1/cv/abc-123.docx");
  });

  it("rejects a path with .. traversal", () => {
    const result = validateStorageKey("users/user-1/../../etc/passwd");
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/traversal|invalid/i);
  });

  it("rejects an absolute filesystem path", () => {
    const result = validateStorageKey("/etc/passwd");
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/absolute|invalid/i);
  });

  it("rejects a Windows drive-style path", () => {
    const result = validateStorageKey("C:\\Windows\\System32\\config\\SAM");
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/absolute|invalid|drive/i);
  });

  it("rejects a backslash traversal path", () => {
    const result = validateStorageKey("users\\..\\..\\etc\\passwd");
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/traversal|invalid/i);
  });

  it("rejects an empty storage key", () => {
    const result = validateStorageKey("");
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/empty|invalid/i);
  });

  it("rejects a storage key with only slashes", () => {
    const result = validateStorageKey("///");
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/absolute|invalid|empty/i);
  });

  it("rejects a path with a null byte", () => {
    const result = validateStorageKey("users/user-1/cv/file.pdf\x00");
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/invalid|null|null byte/i);
  });

  it("valid files remain readable (valid path passes)", () => {
    const result = validateStorageKey("users/user-1/application_docs/doc-456.pdf");
    expect(result.ok).toBe(true);
    expect(result.key).toBe("users/user-1/application_docs/doc-456.pdf");
  });
});
