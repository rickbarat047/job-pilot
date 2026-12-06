#!/usr/bin/env node
// Pure helpers for age-encrypted JobPilot database backups.
// The private age identity is NEVER handled here: it stays offline with the
// operator. Only the public recipient (BACKUP_AGE_RECIPIENT) is allowed.

export const ENCRYPTED_ARTIFACT_PATTERNS = Object.freeze(["*.age", "*.age.sha256"]);

export function encryptedArtifactPatterns() {
  return ENCRYPTED_ARTIFACT_PATTERNS;
}

export function validateAgeRecipient(raw) {
  if (typeof raw !== "string" || raw.trim() === "") {
    throw new Error("BACKUP_AGE_RECIPIENT is required for encrypted backups.");
  }
  const value = raw.trim();
  if (!/^age1[0-9a-z]+$/i.test(value) || /[^ -~]/.test(value)) {
    throw new Error("BACKUP_AGE_RECIPIENT must be a valid age1 public recipient.");
  }
  return value;
}

export function buildBundleCommand({ outFile, inputs }) {
  return { binary: "tar", args: ["-czf", outFile, ...inputs] };
}

export function buildEncryptCommand({ recipient, input, output, ageBin = "age" }) {
  const publicRecipient = validateAgeRecipient(recipient);
  return {
    binary: ageBin,
    args: ["-r", publicRecipient, "-o", output, input],
  };
}

export function buildAgeKeygenCommand({ output, ageKeygenBin = "age-keygen" }) {
  return { binary: ageKeygenBin, args: ["-o", output] };
}

export function buildDecryptCommand({ identityFile, input, output, ageBin = "age" }) {
  return {
    binary: ageBin,
    args: ["-d", "-i", identityFile, "-o", output, input],
  };
}

/**
 * @param {{file?: string, output?: string, checksumFile?: string, verify?: boolean}} options
 */
export function buildChecksumCommand({ file, output, checksumFile, verify = false }) {
  if (verify) {
    const target = checksumFile || output;
    if (!target) throw new Error("checksumFile is required for checksum verification.");
    return { binary: "sha256sum", args: ["-c", target], outputFile: null };
  }
  if (!file) throw new Error("file is required for checksum generation.");
  return {
    binary: "sha256sum",
    args: [file],
    outputFile: output || `${file}.sha256`,
  };
}

/** Assert an artifact list contains only encrypted bundles/checksums. */
export function assertOnlyEncryptedArtifacts(files) {
  const plaintext = (files || []).filter(
    (name) => typeof name === "string" && !/\.age(\.sha256)?$/i.test(name),
  );
  if (plaintext.length > 0) {
    throw new Error(
      `Refusing to upload plaintext backup artifacts: ${plaintext.join(", ")}`,
    );
  }
  return true;
}
