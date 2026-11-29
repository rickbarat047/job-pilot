import { describe, it, expect } from "vitest";
import {
  validateAgeRecipient,
  buildBundleCommand,
  buildEncryptCommand,
  buildDecryptCommand,
  buildChecksumCommand,
  encryptedArtifactPatterns,
  assertOnlyEncryptedArtifacts,
  buildAgeKeygenCommand,
} from "../../scripts/backup-encryption.mjs";

const RECIPIENT = "age1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq";

describe("age recipient validation", () => {
  it("rejects a missing recipient", () => {
    expect(() => validateAgeRecipient("")).toThrow(/BACKUP_AGE_RECIPIENT is required/);
    expect(() => validateAgeRecipient(undefined)).toThrow(/BACKUP_AGE_RECIPIENT is required/);
  });

  it("rejects malformed recipients", () => {
    expect(() => validateAgeRecipient("ssh-rsa AAAA")).toThrow(/age1/);
    expect(() => validateAgeRecipient("AGE-SECRET-KEY-1abc")).toThrow(/age1/);
    expect(() => validateAgeRecipient("age1短")).toThrow(/age1/);
  });

  it("accepts a well-formed age1 recipient", () => {
    expect(validateAgeRecipient(RECIPIENT)).toBe(RECIPIENT);
  });
});

describe("backup encryption commands", () => {
  it("bundles the dump and manifest before encryption", () => {
    const cmd = buildBundleCommand({
      outFile: "bundle.tar.gz",
      inputs: ["jobpilot-backup.dump", "jobpilot-backup.dump.manifest.json"],
    });
    expect(cmd.binary).toBe("tar");
    expect(cmd.args).toEqual([
      "-czf",
      "bundle.tar.gz",
      "jobpilot-backup.dump",
      "jobpilot-backup.dump.manifest.json",
    ]);
  });

  it("encrypts with the public recipient only — no private identity in argv", () => {
    const cmd = buildEncryptCommand({
      recipient: RECIPIENT,
      input: "bundle.tar.gz",
      output: "bundle.tar.gz.age",
      ageBin: "age",
    });
    expect(cmd.binary).toBe("age");
    expect(cmd.args).toEqual(["-r", RECIPIENT, "-o", "bundle.tar.gz.age", "bundle.tar.gz"]);
    expect(cmd.args.join(" ")).not.toMatch(/AGE-SECRET-KEY/);
  });

  it("builds a test-only keygen command with an explicit output", () => {
    const cmd = buildAgeKeygenCommand({ output: "test-key.txt", ageKeygenBin: "age-keygen" });
    expect(cmd.binary).toBe("age-keygen");
    expect(cmd.args).toEqual(["-o", "test-key.txt"]);
  });

  it("builds a decrypt command that uses the offline identity explicitly", () => {
    const cmd = buildDecryptCommand({
      identityFile: "offline-key.txt",
      input: "bundle.tar.gz.age",
      output: "bundle.tar.gz",
      ageBin: "age",
    });
    expect(cmd.args).toEqual(["-d", "-i", "offline-key.txt", "-o", "bundle.tar.gz", "bundle.tar.gz.age"]);
  });

  it("uses sha256sum for checksum generation and verification", () => {
    const gen = buildChecksumCommand({ file: "bundle.tar.gz.age", output: "bundle.tar.gz.age.sha256" });
    expect(gen.binary).toBe("sha256sum");
    expect(gen.args).toEqual(["bundle.tar.gz.age"]);
    expect(gen.outputFile).toBe("bundle.tar.gz.age.sha256");
    const check = buildChecksumCommand({ file: "bundle.tar.gz.age", checksumFile: "bundle.tar.gz.age.sha256", verify: true });
    expect(check.args).toEqual(["-c", "bundle.tar.gz.age.sha256"]);
  });
});

describe("artifact upload safety", () => {
  it("only allows encrypted artifacts and checksums to be uploaded", () => {
    expect(encryptedArtifactPatterns()).toEqual(["*.age", "*.age.sha256"]);
    expect(() =>
      assertOnlyEncryptedArtifacts([
        "jobpilot-backup-2026.dump",
        "jobpilot-backup-2026.dump.age",
        "jobpilot-backup-2026.dump.age.sha256",
      ]),
    ).toThrow(/plaintext/);
    expect(() =>
      assertOnlyEncryptedArtifacts([
        "jobpilot-backup-2026.dump.age",
        "jobpilot-backup-2026.dump.age.sha256",
      ]),
    ).not.toThrow();
  });

  it("rejects raw SQL and plaintext manifests", () => {
    for (const file of [
      "backup.sql",
      "manifest.json",
      "bundle.tar.gz",
      "jobpilot.db",
      "bundle.tar.gz.age.manifest.json",
    ]) {
      expect(() => assertOnlyEncryptedArtifacts([file])).toThrow(/plaintext/);
    }
  });
});
