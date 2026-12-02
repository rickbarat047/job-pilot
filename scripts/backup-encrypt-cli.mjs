#!/usr/bin/env node
// Package a verified PostgreSQL backup bundle and encrypt it with age before
// GitHub Actions uploads anything. Only *.age and *.age.sha256 may remain in
// the output directory. The private age identity is never read here.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  assertOnlyEncryptedArtifacts,
  buildBundleCommand,
  buildEncryptCommand,
  validateAgeRecipient,
} from "./backup-encryption.mjs";

/**
 * @typedef {object} EncryptionDeps
 * @property {string} outDir
 * @property {string} ageBin
 * @property {string} tarBin
 * @property {string | undefined} recipient
 * @property {(binary: string, args: string[], cwd: string) => void} run
 * @property {() => string[]} list
 * @property {(name: string) => boolean} exists
 * @property {(name: string, encoding?: BufferEncoding) => any} read
 * @property {(name: string, data: string | Uint8Array) => void} write
 * @property {(name: string) => void} remove
 * @property {(message: string) => void} log
 * @property {(message: string) => void} logError
 */

function optionValue(argv, flag, fallback) {
  const index = argv.indexOf(flag);
  return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback;
}

function defaultDeps({ outDir, ageBin, tarBin, recipient, log, logError }) {
  return {
    outDir,
    ageBin,
    tarBin,
    recipient,
    run(binary, args, cwd) {
      const result = spawnSync(binary, args, {
        cwd,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
      if (result.error) throw result.error;
      if (result.status !== 0) {
        const detail = `${result.stderr || ""}\n${result.stdout || ""}`.trim();
        throw new Error(
          `${binary} exited with code ${result.status}${detail ? `: ${detail.slice(0, 1000)}` : ""}`,
        );
      }
    },
    list: () => readdirSync(outDir),
    exists: (name) => existsSync(join(outDir, name)),
    read: (name, encoding) => readFileSync(join(outDir, name), encoding),
    write: (name, data) => writeFileSync(join(outDir, name), data),
    remove: (name) => rmSync(join(outDir, name), { force: true }),
    log,
    logError,
  };
}

// Ownership is only certain when exactly one candidate dump exists. With zero
// or several dumps we fail closed and delete nothing: an ambiguous name might
// belong to a different backup and must never be removed.
function selectOwnedFiles(deps) {
  const names = deps.list();
  const dumps = names.filter(
    (name) => name.startsWith("jobpilot-backup-") && name.endsWith(".dump"),
  );
  if (dumps.length !== 1) {
    throw new Error(
      `Expected exactly one jobpilot-backup-*.dump in ${deps.outDir}, found ${dumps.length}`,
    );
  }
  const dump = dumps[0];
  const manifest = `${dump}.manifest.json`;
  const bundle = `${dump.replace(/\.dump$/, "")}.tar.gz`;
  const encrypted = `${bundle}.age`;
  const checksum = `${encrypted}.sha256`;
  return {
    plaintext: [dump, manifest, bundle],
    owned: [dump, manifest, bundle, encrypted, checksum],
    dump,
    manifest,
    bundle,
    encrypted,
    checksum,
  };
}

// Node crypto keeps this portable on Windows; the sha256sum helper remains
// available for Linux CI and operator scripts that prefer the CLI.
function writeChecksum(name, deps) {
  const digest = createHash("sha256").update(deps.read(name)).digest("hex");
  const checksumName = `${name}.sha256`;
  deps.write(checksumName, `${digest}  ${basename(name)}\n`);
  return checksumName;
}

function verifyChecksum(name, checksumName, deps) {
  const expected = deps.read(checksumName, "utf8").trim().split(/\s+/)[0];
  const actual = createHash("sha256").update(deps.read(name)).digest("hex");
  if (!expected || expected !== actual) {
    throw new Error("Encrypted backup checksum verification failed");
  }
}

/**
 * Validate, encrypt and clean up one backup pair.
 *
 * Selection runs before validation so the exact owned files are known before
 * anything can throw. Every validation and side effect is inside the try, so
 * any failure removes only those owned files plus any partial outputs.
 *
 * @param {EncryptionDeps} deps
 * @returns {0 | 1} 0 only when artifacts are verified and no cleanup failed.
 */
export function runBackupEncryption(deps) {
  let selected = null;
  const cleanupFailures = [];

  function removeOwned(files, label) {
    for (const name of files) {
      try {
        deps.remove(name);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        cleanupFailures.push(`${label} of ${name}: ${detail}`);
      }
    }
  }

  try {
    // 1. Select before validation that can throw.
    selected = selectOwnedFiles(deps);

    // 2. Validate the recipient and the selected pair.
    const recipient = validateAgeRecipient(deps.recipient);
    if (!deps.exists(selected.manifest)) {
      throw new Error(`Missing integrity manifest for ${selected.dump}`);
    }

    // 3. Bundle and encrypt.
    deps.run(
      deps.tarBin,
      buildBundleCommand({
        outFile: selected.bundle,
        inputs: [selected.dump, selected.manifest],
      }).args,
      deps.outDir,
    );
    deps.run(
      deps.ageBin,
      buildEncryptCommand({
        recipient,
        input: selected.bundle,
        output: selected.encrypted,
        ageBin: deps.ageBin,
      }).args,
      deps.outDir,
    );

    // 4. Write and verify a portable Node-crypto checksum.
    const checksumName = writeChecksum(selected.encrypted, deps);
    verifyChecksum(selected.encrypted, checksumName, deps);

    // 5. Remove plaintext, then assert only encrypted artifacts remain.
    const failuresBeforeCleanup = cleanupFailures.length;
    removeOwned(selected.plaintext, "plaintext cleanup");
    if (cleanupFailures.length > failuresBeforeCleanup) {
      throw new Error("Failed to remove plaintext backup artifacts");
    }
    assertOnlyEncryptedArtifacts(deps.list());

    deps.log(`Encrypted backup ready: ${selected.encrypted} (${checksumName})`);
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // If selection never succeeded there are no certainly-owned files, so
    // delete nothing rather than risk removing an unrelated backup.
    if (selected) removeOwned(selected.owned, "failure cleanup");
    const suffix = cleanupFailures.length
      ? ` Cleanup failures: ${cleanupFailures.join(" | ")}`
      : "";
    deps.logError(`Backup encryption failed: ${message}${suffix}`);
    return 1;
  }
}

function main(argv = process.argv, env = process.env) {
  const outDir = optionValue(argv, "--out", env.BACKUP_DIR || "./backups");
  const ageBin = optionValue(argv, "--age-bin", env.AGE_BIN || "age");
  const tarBin = env.TAR_BIN || "tar";
  return runBackupEncryption(
    defaultDeps({
      outDir,
      ageBin,
      tarBin,
      recipient: env.BACKUP_AGE_RECIPIENT,
      log: (message) => console.log(message),
      logError: (message) => console.error(message),
    }),
  );
}

// Only auto-run when invoked as a CLI (not when imported for tests).
const invokedDirectly =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  process.exit(main());
}
