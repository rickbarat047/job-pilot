import { describe, it, expect, afterEach } from "vitest";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runBackupEncryption } from "../../scripts/backup-encrypt-cli.mjs";

type Deps = Parameters<typeof runBackupEncryption>[0];

const RECIPIENT =
  "age1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq";
const DUMP = "jobpilot-backup-synthetic.dump";
const MANIFEST = `${DUMP}.manifest.json`;
const BUNDLE = "jobpilot-backup-synthetic.tar.gz";
const ENCRYPTED = `${BUNDLE}.age`;
const CHECKSUM = `${ENCRYPTED}.sha256`;

const tempDirs: string[] = [];

function freshOutDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "jp-enc-cli-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

interface DepOptions {
  recipient?: string | undefined;
  stdout?: string[];
  stderr?: string[];
  run?: Deps["run"];
  remove?: Deps["remove"];
  read?: Deps["read"];
  write?: Deps["write"];
}

function makeDeps(outDir: string, options: DepOptions = {}): Deps {
  const stdout = options.stdout ?? [];
  const stderr = options.stderr ?? [];
  return {
    outDir,
    ageBin: "age",
    tarBin: "tar",
    recipient: options.recipient === undefined ? RECIPIENT : options.recipient,
    run: options.run ?? (() => {}),
    list: () => readdirSync(outDir),
    exists: (name) => existsSync(join(outDir, name)),
    read:
      options.read ??
      ((name, encoding) =>
        encoding
          ? readFileSync(join(outDir, name), encoding)
          : readFileSync(join(outDir, name))),
    write:
      options.write ??
      ((name, data) => {
        writeFileSync(join(outDir, name), data);
      }),
    remove:
      options.remove ??
      ((name) => {
        rmSync(join(outDir, name), { force: true });
      }),
    log: (message) => {
      stdout.push(message);
    },
    logError: (message) => {
      stderr.push(message);
    },
  };
}

function seedPair(outDir: string): void {
  writeFileSync(join(outDir, DUMP), "SYNTHETIC DUMP DATA - NOT PRODUCTION\n");
  writeFileSync(join(outDir, MANIFEST), JSON.stringify({ verified: true, database: "synthetic" }));
}

const successfulRun: Deps["run"] = (binary, _args, cwd) => {
  if (binary === "tar") {
    writeFileSync(join(cwd, BUNDLE), "SYNTHETIC BUNDLE\n");
  } else {
    writeFileSync(join(cwd, ENCRYPTED), "SYNTHETIC AGE CIPHERTEXT\n");
  }
};

describe("backup-encrypt-cli failure paths", () => {
  it("missing recipient removes the selected plaintext and fails closed", () => {
    const outDir = freshOutDir();
    seedPair(outDir);
    const stderr: string[] = [];

    const status = runBackupEncryption(makeDeps(outDir, { recipient: "", stderr }));

    expect(status).toBe(1);
    expect(stderr.join("\n")).toMatch(/BACKUP_AGE_RECIPIENT is required/);
    expect(readdirSync(outDir)).toEqual([]);
  });

  it("malformed recipient removes the selected plaintext and fails closed", () => {
    const outDir = freshOutDir();
    seedPair(outDir);
    const stderr: string[] = [];

    const status = runBackupEncryption(
      makeDeps(outDir, { recipient: "ssh-rsa AAAA", stderr }),
    );

    expect(status).toBe(1);
    expect(stderr.join("\n")).toMatch(/age1/);
    expect(readdirSync(outDir)).toEqual([]);
  });

  it("missing dump fails closed without touching unrelated files", () => {
    const outDir = freshOutDir();
    writeFileSync(join(outDir, "unrelated.txt"), "keep");
    const stderr: string[] = [];

    const status = runBackupEncryption(makeDeps(outDir, { stderr }));

    expect(status).toBe(1);
    expect(stderr.join("\n")).toMatch(/Expected exactly one/);
    expect(readdirSync(outDir)).toEqual(["unrelated.txt"]);
  });

  it("missing manifest removes the selected dump and fails closed", () => {
    const outDir = freshOutDir();
    writeFileSync(join(outDir, DUMP), "SYNTHETIC DUMP DATA\n");
    const stderr: string[] = [];

    const status = runBackupEncryption(makeDeps(outDir, { stderr }));

    expect(status).toBe(1);
    expect(stderr.join("\n")).toMatch(/Missing integrity manifest/);
    expect(readdirSync(outDir)).toEqual([]);
  });

  it("multiple ambiguous dumps fail closed and delete nothing ambiguous", () => {
    const outDir = freshOutDir();
    const names: string[] = [];
    for (const stem of ["jobpilot-backup-a", "jobpilot-backup-b"]) {
      const dump = `${stem}.dump`;
      writeFileSync(join(outDir, dump), "SYNTHETIC\n");
      writeFileSync(join(outDir, `${dump}.manifest.json`), "{}");
      names.push(dump, `${dump}.manifest.json`);
    }
    const stderr: string[] = [];

    const status = runBackupEncryption(makeDeps(outDir, { stderr }));

    expect(status).toBe(1);
    expect(stderr.join("\n")).toMatch(/found 2/);
    expect(readdirSync(outDir).sort()).toEqual(names.sort());
  });

  it("tar failure removes selected plaintext and leaves no artifacts", () => {
    const outDir = freshOutDir();
    seedPair(outDir);
    const stderr: string[] = [];

    const status = runBackupEncryption(
      makeDeps(outDir, {
        stderr,
        run: () => {
          throw new Error("tar failed");
        },
      }),
    );

    expect(status).toBe(1);
    expect(stderr.join("\n")).toMatch(/tar failed/);
    expect(readdirSync(outDir)).toEqual([]);
  });

  it("age failure removes the dump, manifest and partial bundle", () => {
    const outDir = freshOutDir();
    seedPair(outDir);
    const stderr: string[] = [];

    const status = runBackupEncryption(
      makeDeps(outDir, {
        stderr,
        run: (binary, _args, cwd) => {
          if (binary === "tar") writeFileSync(join(cwd, BUNDLE), "partial bundle");
          else throw new Error("age failed");
        },
      }),
    );

    expect(status).toBe(1);
    expect(stderr.join("\n")).toMatch(/age failed/);
    expect(readdirSync(outDir)).toEqual([]);
  });

  it("partial encrypted output is removed on age failure", () => {
    const outDir = freshOutDir();
    seedPair(outDir);
    const stderr: string[] = [];

    const status = runBackupEncryption(
      makeDeps(outDir, {
        stderr,
        run: (binary, _args, cwd) => {
          if (binary === "tar") writeFileSync(join(cwd, BUNDLE), "bundle");
          else {
            writeFileSync(join(cwd, ENCRYPTED), "partial ciphertext");
            throw new Error("age died mid-output");
          }
        },
      }),
    );

    expect(status).toBe(1);
    expect(stderr.join("\n")).toMatch(/age died mid-output/);
    expect(readdirSync(outDir)).toEqual([]);
  });

  it("checksum verification failure removes all owned artifacts", () => {
    const outDir = freshOutDir();
    seedPair(outDir);
    const stderr: string[] = [];

    const status = runBackupEncryption(
      makeDeps(outDir, {
        stderr,
        run: successfulRun,
        read: (name, encoding) => {
          if (name === CHECKSUM && encoding === "utf8") {
            return `${"0".repeat(64)}  ${ENCRYPTED}\n`;
          }
          return encoding
            ? readFileSync(join(outDir, name), encoding)
            : readFileSync(join(outDir, name));
        },
      }),
    );

    expect(status).toBe(1);
    expect(stderr.join("\n")).toMatch(/checksum verification failed/);
    expect(readdirSync(outDir)).toEqual([]);
  });

  it("plaintext cleanup failure is reported and never reports success", () => {
    const outDir = freshOutDir();
    seedPair(outDir);
    const stdout: string[] = [];
    const stderr: string[] = [];

    const status = runBackupEncryption(
      makeDeps(outDir, {
        stdout,
        stderr,
        run: successfulRun,
        remove: (name) => {
          if (name === DUMP) throw new Error("permission denied");
          rmSync(join(outDir, name), { force: true });
        },
      }),
    );

    expect(status).toBe(1);
    expect(stdout.join("\n")).not.toMatch(/Encrypted backup ready/);
    expect(stderr.join("\n")).toMatch(/permission denied/);
    expect(stderr.join("\n")).toMatch(/Cleanup failures/);
  });

  it("successful encryption removes plaintext and writes a valid checksum", () => {
    const outDir = freshOutDir();
    seedPair(outDir);
    const stdout: string[] = [];

    const status = runBackupEncryption(
      makeDeps(outDir, { stdout, run: successfulRun }),
    );

    expect(status).toBe(0);
    expect(stdout.join("\n")).toMatch(/Encrypted backup ready/);
    expect(readdirSync(outDir).sort()).toEqual([ENCRYPTED, CHECKSUM].sort());
    const digest = createHash("sha256")
      .update(readFileSync(join(outDir, ENCRYPTED)))
      .digest("hex");
    expect(readFileSync(join(outDir, CHECKSUM), "utf8")).toContain(digest);
  });

  it("refuses success when unrelated plaintext remains and never deletes it", () => {
    const outDir = freshOutDir();
    seedPair(outDir);
    writeFileSync(join(outDir, "notes.txt"), "keep me");
    const stderr: string[] = [];

    const status = runBackupEncryption(
      makeDeps(outDir, { stderr, run: successfulRun }),
    );

    expect(status).toBe(1);
    expect(stderr.join("\n")).toMatch(/plaintext/);
    expect(readdirSync(outDir)).toEqual(["notes.txt"]);
  });
});
