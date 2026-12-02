import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ageBin = process.env.AGE_BIN || "";
const keygenBin = process.env.AGE_KEYGEN_BIN || "";
const describeLive = ageBin && keygenBin ? describe : describe.skip;

describeLive("live synthetic age encrypt/decrypt", () => {
  it("uploads only encrypted files and restores the dump and manifest", () => {
    const root = mkdtempSync(join(tmpdir(), "jp-age-live-"));
    const backups = join(root, "backups");
    const keys = join(root, "keys");
    const decrypted = join(root, "decrypted.tar.gz");
    try {
      const { mkdirSync } = require("node:fs") as typeof import("node:fs");
      mkdirSync(backups);
      mkdirSync(keys);
      const keyPath = join(keys, "test-key.txt");
      const recipientPath = join(keys, "recipient.txt");
      const keygen = spawnSync(keygenBin, ["-o", keyPath], { encoding: "utf8" });
      expect(keygen.status).toBe(0);
      writeFileSync(recipientPath, (keygen.stderr || "").match(/age1[\w]+\b/)?.[0] || "");
      const recipient = readFileSync(recipientPath, "utf8").trim();
      expect(recipient).toMatch(/^age1/);

      const dumpPath = join(backups, "jobpilot-backup-live.dump");
      const manifestPath = `${dumpPath}.manifest.json`;
      writeFileSync(dumpPath, "SYNTHETIC PGDMP DATA - NOT PRODUCTION\n");
      writeFileSync(manifestPath, JSON.stringify({ schemaVersion: 1, database: "synthetic", verified: true }));

      const run = spawnSync(
        process.execPath,
        ["scripts/backup-encrypt-cli.mjs", "--out", backups, "--age-bin", ageBin],
        { cwd: process.cwd(), encoding: "utf8", env: { ...process.env, BACKUP_AGE_RECIPIENT: recipient } },
      );
      expect(run.status).toBe(0);
      const files = readdirSync(backups).sort();
      expect(files.every((f) => f.endsWith(".age") || f.endsWith(".age.sha256"))).toBe(true);
      expect(files.some((f) => f.endsWith(".age"))).toBe(true);

      const encrypted = join(backups, files.find((f) => f.endsWith(".age"))!);
      const dec = spawnSync(ageBin, ["-d", "-i", keyPath, "-o", decrypted, encrypted], { encoding: "utf8" });
      expect(dec.status).toBe(0);
      const list = spawnSync("tar", ["-tzf", decrypted], { encoding: "utf8" });
      expect(list.status).toBe(0);
      expect(list.stdout).toContain("jobpilot-backup-live.dump");
      expect(list.stdout).toContain("jobpilot-backup-live.dump.manifest.json");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
