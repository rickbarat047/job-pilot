import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BackupConfigError,
  buildPgEnv,
  buildPgTlsConfig,
  parseConnectionUrl,
} from "../../scripts/backup-lib.mjs";

const PROD_URL = "postgres://jobpilot:super-secret@db.example.com:5432/jobpilot";
const PROD_URL_WITH_REQUIRE = `${PROD_URL}?sslmode=require`;
const LOCAL_DISABLE_URL =
  "postgres://jobpilot:local-only@127.0.0.1:5432/jobpilot_test?sslmode=disable";
const CA_ERROR = /DATABASE_CA_CERT_PATH|trusted CA|verify-full/i;

const ENV_KEYS = ["NODE_ENV", "DATABASE_CA_CERT_PATH", "POSTGRES_CA_CERT_PATH"] as const;
const originalEnv: Record<string, string | undefined> = {};
for (const key of ENV_KEYS) originalEnv[key] = process.env[key];

let tempDir = "";
let caPath = "";

beforeEach(() => {
  tempDir = mkdtempSync(join(tmpdir(), "jp031-ca-"));
  caPath = join(tempDir, "ca.pem");
  writeFileSync(
    caPath,
    "-----BEGIN CERTIFICATE-----\nJP031-TEST-CA\n-----END CERTIFICATE-----\n",
  );
});

afterEach(() => {
  rmSync(tempDir, { recursive: true, force: true });
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("JP-031 production libpq TLS", () => {
  it("defaults to verify-full in production when the URL has no sslmode", () => {
    expect(parseConnectionUrl(PROD_URL, "DATABASE_URL", { nodeEnv: "production" }).sslmode).toBe(
      "verify-full",
    );
  });

  it("sets PGSSLMODE=verify-full and PGSSLROOTCERT from DATABASE_CA_CERT_PATH", () => {
    process.env.DATABASE_CA_CERT_PATH = caPath;
    const env = buildPgEnv(parseConnectionUrl(PROD_URL), {
      nodeEnv: "production",
      sslDisabled: false,
    });
    expect(env.PGSSLMODE).toBe("verify-full");
    expect(env.PGSSLROOTCERT).toBe(caPath);
    expect(env.PGPASSWORD).toBe("super-secret");
  });

  it("prefers DATABASE_CA_CERT_PATH and falls back to POSTGRES_CA_CERT_PATH", () => {
    process.env.DATABASE_CA_CERT_PATH = caPath;
    process.env.POSTGRES_CA_CERT_PATH = join(tempDir, "missing.pem");
    expect(buildPgEnv(parseConnectionUrl(PROD_URL), { nodeEnv: "production" }).PGSSLROOTCERT).toBe(
      caPath,
    );

    delete process.env.DATABASE_CA_CERT_PATH;
    process.env.POSTGRES_CA_CERT_PATH = caPath;
    expect(buildPgEnv(parseConnectionUrl(PROD_URL), { nodeEnv: "production" }).PGSSLROOTCERT).toBe(
      caPath,
    );
  });

  it("fails closed with a sanitized error when the CA is missing or unreadable", () => {
    delete process.env.DATABASE_CA_CERT_PATH;
    delete process.env.POSTGRES_CA_CERT_PATH;
    expect(() => buildPgEnv(parseConnectionUrl(PROD_URL), { nodeEnv: "production" })).toThrow(
      BackupConfigError,
    );
    expect(() => buildPgEnv(parseConnectionUrl(PROD_URL), { nodeEnv: "production" })).toThrow(
      CA_ERROR,
    );

    process.env.DATABASE_CA_CERT_PATH = join(tempDir, "does-not-exist.pem");
    try {
      buildPgEnv(parseConnectionUrl(PROD_URL), { nodeEnv: "production" });
      throw new Error("expected buildPgEnv to fail closed");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      expect(message).toMatch(CA_ERROR);
      expect(message).not.toContain("super-secret");
      expect(message).not.toContain(tempDir);
    }
  });

  it("fails closed when DATABASE_SSL=false tries to disable TLS in production", () => {
    process.env.DATABASE_CA_CERT_PATH = caPath;
    expect(() =>
      buildPgEnv(parseConnectionUrl(PROD_URL), { nodeEnv: "production", sslDisabled: true }),
    ).toThrow(/DATABASE_SSL=false|not allowed in production/i);
  });

  it("never permits require/prefer/disable/verify-ca from a URL in production", () => {
    for (const mode of ["require", "prefer", "disable", "verify-ca"]) {
      expect(() =>
        parseConnectionUrl(`${PROD_URL}?sslmode=${mode}`, "DATABASE_URL", {
          nodeEnv: "production",
        }),
      ).toThrow(/verify-full|not allowed in production/i);
    }
  });

  it("cannot downgrade PGSSLMODE via a parsed URL sslmode query param", () => {
    process.env.DATABASE_CA_CERT_PATH = caPath;
    // Parsed outside production so the downgrade param is readable; buildPgEnv
    // must still force verify-full regardless of the parsed value.
    const conn = parseConnectionUrl(PROD_URL_WITH_REQUIRE, "DATABASE_URL", { nodeEnv: "test" });
    expect(conn.sslmode).toBe("require");
    expect(buildPgEnv(conn, { nodeEnv: "production", sslDisabled: false }).PGSSLMODE).toBe(
      "verify-full",
    );
  });

  it("uses process.env.NODE_ENV by default", () => {
    vi.stubEnv("NODE_ENV", "production");
    process.env.DATABASE_CA_CERT_PATH = caPath;
    expect(buildPgEnv(parseConnectionUrl(PROD_URL)).PGSSLMODE).toBe("verify-full");
  });

  it("configures node-postgres with rejectUnauthorized and the trusted CA in production", () => {
    const config = buildPgTlsConfig({ nodeEnv: "production", caCertPath: caPath });
    expect(config.ssl).not.toBe(false);
    if (typeof config.ssl === "object") {
      expect(config.ssl.rejectUnauthorized).toBe(true);
      expect(config.ssl.ca).toContain("BEGIN CERTIFICATE");
    }
  });

  it("fails closed for node-postgres when the production CA is unavailable", () => {
    delete process.env.DATABASE_CA_CERT_PATH;
    delete process.env.POSTGRES_CA_CERT_PATH;
    expect(() => buildPgTlsConfig({ nodeEnv: "production" })).toThrow(BackupConfigError);
    expect(() => buildPgTlsConfig({ nodeEnv: "production" })).toThrow(CA_ERROR);
  });
});

describe("JP-031 local disposable database TLS", () => {
  it("keeps sslmode=disable for local hosts outside production", () => {
    const conn = parseConnectionUrl(LOCAL_DISABLE_URL, "DATABASE_URL", { nodeEnv: "test" });
    expect(conn.sslmode).toBe("disable");
    expect(buildPgEnv(conn, { sslDisabled: true, nodeEnv: "test" }).PGSSLMODE).toBe("disable");
    expect(buildPgTlsConfig({ sslDisabled: true, nodeEnv: "test" }).ssl).toBe(false);
  });

  it("refuses sslmode=disable for a non-local host outside production", () => {
    expect(() =>
      parseConnectionUrl(`${PROD_URL}?sslmode=disable`, "DATABASE_URL", { nodeEnv: "test" }),
    ).toThrow(/local/i);
  });
});
