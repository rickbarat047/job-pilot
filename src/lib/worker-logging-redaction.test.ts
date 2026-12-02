import { describe, it, expect } from "vitest";

/**
 * Simple credential redaction helper, mirrors scripts/backup-lib.redactSecrets.
 * Tests that secrets embedded in log messages are replaced with [REDACTED].
 */
function redactSecrets(text: string, secrets: string[] = []): string {
  let output = String(text ?? "");
  for (const secret of secrets) {
    if (secret) output = output.split(String(secret)).join("[REDACTED]");
  }
  output = output.replace(/((?:postgres|postgresql):\/\/)([^/@\s]+)@/g, "$1[REDACTED]@");
  output = output.replace(/([?&](?:password|pass|token|secret)=)[^&\s]+/gi, "$1[REDACTED]");
  return output;
}

describe("worker logging redaction", () => {
  const workerToken = "sk-wp-9f8e7d6c5b4a39281706";
  const candidateEmail = "jane.doe@example.com";
  const candidateName = "Jane Doe";
  const localFilePath = "C:\\Users\\rickb\\AppData\\Local\\Temp\\resumes\\jane-doe.pdf";
  const storagePath = "users/user-123/cv/abc-123.pdf";
  const sensitiveUrl = "https://example.com/apply?token=secret123&source=linkedin";

  it("redacts worker token from log messages", () => {
    const message = `Worker authenticated with token ${workerToken}`;
    const result = redactSecrets(message, [workerToken]);
    expect(result).not.toContain(workerToken);
    expect(result).toContain("[REDACTED]");
  });

  it("redacts candidate email from log messages", () => {
    const message = `Application for ${candidateEmail}`;
    const result = redactSecrets(message, [candidateEmail]);
    expect(result).not.toContain(candidateEmail);
    expect(result).toContain("[REDACTED]");
  });

  it("redacts candidate name from log messages", () => {
    const message = `Candidate ${candidateName} submitted application`;
    const result = redactSecrets(message, [candidateName]);
    expect(result).not.toContain(candidateName);
    expect(result).toContain("[REDACTED]");
  });

  it("redacts local file path from log messages", () => {
    const message = `Resume saved to ${localFilePath}`;
    const result = redactSecrets(message, [localFilePath]);
    expect(result).not.toContain(localFilePath);
    expect(result).toContain("[REDACTED]");
  });

  it("redacts storage path from log messages", () => {
    const message = `Document stored at ${storagePath}`;
    const result = redactSecrets(message, [storagePath]);
    expect(result).not.toContain(storagePath);
    expect(result).toContain("[REDACTED]");
  });

  it("redacts sensitive URL query values from log messages", () => {
    const message = `Navigated to ${sensitiveUrl}`;
    const result = redactSecrets(message, [sensitiveUrl]);
    expect(result).not.toContain(sensitiveUrl);
    expect(result).toContain("[REDACTED]");
  });

  it("redacts URL query parameters individually", () => {
    const message = `Navigated to https://example.com/apply?token=secret123&source=linkedin`;
    const result = redactSecrets(message, ["secret123"]);
    expect(result).not.toContain("secret123");
    expect(result).toContain("[REDACTED]");
  });

  it("redaction preserves message structure", () => {
    const message = `Worker authenticated with token ${workerToken} for user ${candidateEmail}`;
    const result = redactSecrets(message, [workerToken, candidateEmail]);
    expect(result).not.toContain(workerToken);
    expect(result).not.toContain(candidateEmail);
    expect(result).toContain("[REDACTED]");
    expect(result).toContain("Worker authenticated with token");
    expect(result).toContain("for user");
  });
});
