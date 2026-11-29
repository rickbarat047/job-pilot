#!/usr/bin/env node
// Package a verified PostgreSQL backup bundle and encrypt it with age before
// GitHub Actions uploads anything. Only *.age and *.age.sha256 may remain in
// the output directory. The private age identity is never read here.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import {
  assertOnlyEncryptedArtifacts,
  buildBundleCommand,
  buildEncryptCommand,
  validateAgeRecipient,
} from "./backup-encryption.mjs";

function optionValue(flag, fallback) {
  const index = process.argv.indexOf(flag);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const outDir = optionValue("--out", process.env.BACKUP_DIR || "./backups");
const ageBin = optionValue("--age-bin", process.env.AGE_BIN || "age");
const tarBin = process.env.TAR_BIN || "tar";

function run(binary, args) {
  const result = spawnSync(binary, args, {
    cwd: outDir,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail = `${result.stderr || ""}\n${result.stdout || ""}`.trim();
    throw new Error(`${binary} exited with code ${result.status}${detail ? `: ${detail.slice(0, 1000)}` : ""}`);
  }
}

function findBackupPair() {
  const files = readdirSync(outDir);
  const dumps = files.filter((name) => name.startsWith("jobpilot-backup-") && name.endsWith(".dump"));
  if (dumps.length !== 1) {
    throw new Error(`Expected exactly one jobpilot-backup-*.dump in ${outDir}, found ${dumps.length}`);
  }
  const dump = dumps[0];
  const manifest = `${dump}.manifest.json`;
  if (!existsSync(join(outDir, manifest))) {
    throw new Error(`Missing integrity manifest for ${dump}`);
  }
  return { dump, manifest, stem: dump.replace(/\.dump$/, "") };
}

// Node crypto keeps this portable on Windows; the sha256sum helper remains
// available for Linux CI and operator scripts that prefer the CLI.
function writeChecksum(filePath) {
  const hash = createHash("sha256").update(readFileSync(filePath)).digest("hex");
  const checksumPath = `${filePath}.sha256`;
  writeFileSync(checksumPath, `${hash}  ${basename(filePath)}\n`);
  return checksumPath;
}

function verifyChecksum(filePath, checksumPath) {
  const expected = readFileSync(checksumPath, "utf8").trim().split(/\s+/)[0];
  const actual = createHash("sha256").update(readFileSync(filePath)).digest("hex");
  if (!expected || expected !== actual) {
    throw new Error("Encrypted backup checksum verification failed");
  }
}

function cleanup(files) {
  for (const name of files) {
    try {
      rmSync(join(outDir, name), { force: true });
    } catch {
      // best effort; encryption failure still prevents upload
    }
  }
}

function main() {
  const recipient = validateAgeRecipient(process.env.BACKUP_AGE_RECIPIENT);
  const { dump, manifest, stem } = findBackupPair();

  const bundle = `${stem}.tar.gz`;
  const encrypted = `${bundle}.age`;
  const checksum = `${encrypted}.sha256`;
  const plaintext = [dump, manifest, bundle];

  try {
    run(tarBin, buildBundleCommand({ outFile: bundle, inputs: [dump, manifest] }).args);
    run(ageBin, buildEncryptCommand({ recipient, input: bundle, output: encrypted, ageBin }).args);

    const checksumPath = writeChecksum(join(outDir, encrypted));
    verifyChecksum(join(outDir, encrypted), checksumPath);

    cleanup(plaintext);
    assertOnlyEncryptedArtifacts(readdirSync(outDir));
    console.log(`Encrypted backup ready: ${encrypted} (${checksum})`);
    return 0;
  } catch (error) {
    cleanup([...plaintext, encrypted, checksum, `${encrypted}.sha256`].filter(Boolean));
    console.error(`Backup encryption failed: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

process.exit(main());
