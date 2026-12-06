import { describe, it, expect } from "vitest";
import { redactError, redactMessage } from "../../scripts/browser-worker-lib.mjs";
import { createOneShotDrainWorker } from "../../scripts/browser-worker.mjs";

describe("worker logging redaction (shared sanitizer)", () => {
  const workerToken = "sk-wp-9f8e7d6c5b4a39281706";
  const pgUrl = "postgres://jobpilot:super-secret@db.example.com:6543/jobpilot";
  const candidateEmail = "jane.doe@example.com";
  const candidatePhone = "+1-555-0123";
  const candidateName = "Jane Doe";
  const localFilePath = "C:\\Users\\rickb\\AppData\\Local\\Temp\\resumes\\jane-doe.pdf";
  const storagePath = "users/user-123/cv/abc-123.pdf";
  const sensitiveUrl = "https://example.com/apply?token=secret123&source=linkedin";

  describe("redactMessage — replaces known secrets", () => {
    it("redacts worker token", () => {
      const result = redactMessage(`Worker authenticated with token ${workerToken}`, [workerToken]);
      expect(result).not.toContain(workerToken);
      expect(result).toContain("[REDACTED]");
    });

    it("redacts PostgreSQL connection URL", () => {
      const result = redactMessage(`pg_dump ${pgUrl} failed`, [pgUrl]);
      expect(result).not.toContain("super-secret");
      expect(result).not.toContain("db.example.com");
      expect(result).toContain("[REDACTED]");
    });

    it("redacts candidate email", () => {
      const result = redactMessage(`Application for ${candidateEmail}`, [candidateEmail]);
      expect(result).not.toContain(candidateEmail);
      expect(result).toContain("[REDACTED]");
    });

    it("redacts candidate phone", () => {
      const result = redactMessage(`Phone: ${candidatePhone}`, [candidatePhone]);
      expect(result).not.toContain(candidatePhone);
      expect(result).toContain("[REDACTED]");
    });

    it("redacts candidate name", () => {
      const result = redactMessage(`Candidate ${candidateName} applied`, [candidateName]);
      expect(result).not.toContain(candidateName);
      expect(result).toContain("[REDACTED]");
    });

    it("redacts local file path", () => {
      const result = redactMessage(`Resume saved to ${localFilePath}`, [localFilePath]);
      expect(result).not.toContain(localFilePath);
      expect(result).toContain("[REDACTED]");
    });

    it("redacts storage path", () => {
      const result = redactMessage(`Document stored at ${storagePath}`, [storagePath]);
      expect(result).not.toContain(storagePath);
      expect(result).toContain("[REDACTED]");
    });

    it("redacts sensitive URL query parameters", () => {
      const result = redactMessage(`Navigated to ${sensitiveUrl}`, [sensitiveUrl]);
      expect(result).not.toContain(sensitiveUrl);
      expect(result).toContain("[REDACTED]");
    });

    it("redacts token parameter value in URL", () => {
      const result = redactMessage("Navigated to https://example.com/apply?token=secret123", ["secret123"]);
      expect(result).not.toContain("secret123");
      expect(result).toContain("[REDACTED]");
    });

    it("redacts multiple secrets", () => {
      const message = `Worker ${workerToken} for user ${candidateEmail} at ${candidatePhone}`;
      const result = redactMessage(message, [workerToken, candidateEmail, candidatePhone]);
      expect(result).not.toContain(workerToken);
      expect(result).not.toContain(candidateEmail);
      expect(result).not.toContain(candidatePhone);
      expect(result.split("[REDACTED]").length).toBe(4);
    });
  });

  describe("redactError — returns safe categories, never raw messages", () => {
    it("returns 'auth' for 401 errors", () => {
      const err = new Error("Invalid worker token.");
      Object.defineProperty(err, "status", { value: 401 });
      expect(redactError(err)).toBe("auth");
    });

    it("returns 'auth' for 403 errors", () => {
      const err = new Error("Forbidden");
      Object.defineProperty(err, "status", { value: 403 });
      expect(redactError(err)).toBe("auth");
    });

    it("returns 'timeout' for network timeouts", () => {
      const err = new Error("fetch failed: connection timed out");
      expect(redactError(err)).toBe("timeout");
    });

    it("returns 'http_5xx' for 500 errors", () => {
      const err = new Error("Internal Server Error");
      Object.defineProperty(err, "status", { value: 500 });
      expect(redactError(err)).toBe("http_5xx");
    });

    it("returns 'http_4xx' for 400 errors", () => {
      const err = new Error("Bad Request");
      Object.defineProperty(err, "status", { value: 400 });
      expect(redactError(err)).toBe("http_4xx");
    });

    it("returns 'network' for DNS errors", () => {
      const err = new Error("getaddrinfo ENOTFOUND db.example.com");
      expect(redactError(err)).toBe("network");
    });

    it("returns 'network' for ECONNREFUSED", () => {
      const err = new Error("connect ECONNREFUSED 127.0.0.1:5432");
      expect(redactError(err)).toBe("network");
    });

    it("returns 'unknown' for unrecognized errors", () => {
      const err = new Error("Something unexpected happened");
      expect(redactError(err)).toBe("unknown");
    });

    it("never includes raw error message in output", () => {
      const err = new Error("secret token sk-wp-9f8e7d6c5b4a39281706 leaked");
      const result = redactError(err);
      expect(result).not.toContain("sk-wp-9f8e7d6c5b4a39281706");
      expect(result).not.toContain("Something unexpected");
      expect(typeof result).toBe("string");
      expect(result.length).toBeGreaterThan(0);
    });

    it("handles non-Error objects safely", () => {
      const result = redactError("just a string error");
      expect(typeof result).toBe("string");
      expect(result.length).toBeGreaterThan(0);
    });

    it("handles null/undefined safely", () => {
      expect(redactError(null)).toBe("unknown");
      expect(redactError(undefined)).toBe("unknown");
    });
  });

  describe("no raw secrets in any output", () => {
    it("one-shot worker logs safe categories for rejected requests", async () => {
      const logs: string[] = [];
      const controller = new AbortController();
      const worker = createOneShotDrainWorker({
        deps: {
          token: workerToken,
          baseUrl: "https://jobpilot.example",
          signal: controller.signal,
          now: () => 0,
          fetch: async () => ({
            ok: false,
            status: 401,
            text: async () => `Invalid worker token ${workerToken}`,
          }),
          log: (level: string, message: string) => logs.push(`${level}: ${message}`),
          sleep: async () => {},
          executionReporter: {
            start: async () => {},
            complete: async () => {},
          },
        },
        config: { maxRuntimeMs: 1, drainIdleMs: 1 },
      });

      const summary = await worker.run();

      expect(summary.exitCode).toBe(1);
      expect(logs.join(" ")).toContain("auth");
      expect(logs.join(" ")).not.toContain(workerToken);
      expect(logs.join(" ")).not.toContain("Invalid worker token");
    });

    it("redactError never emits worker token", () => {
      const err = new Error(`Authentication failed with token ${workerToken}`);
      const result = redactError(err);
      expect(result).not.toContain(workerToken);
    });

    it("redactMessage never emits candidate PII", () => {
      const message = `Candidate ${candidateName} (${candidateEmail}, ${candidatePhone}) applied`;
      const result = redactMessage(message, [candidateName, candidateEmail, candidatePhone]);
      expect(result).not.toContain(candidateName);
      expect(result).not.toContain(candidateEmail);
      expect(result).not.toContain(candidatePhone);
    });

    it("redactMessage never emits storage paths", () => {
      const result = redactMessage(`Saved to ${localFilePath} and ${storagePath}`, [localFilePath, storagePath]);
      expect(result).not.toContain(localFilePath);
      expect(result).not.toContain(storagePath);
    });

    it("redactMessage never renders sensitive URLs", () => {
      const result = redactMessage(`Visited ${sensitiveUrl}`, [sensitiveUrl]);
      expect(result).not.toContain(sensitiveUrl);
      expect(result).not.toContain("secret123");
    });
  });
});
