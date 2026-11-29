import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import tls from "node:tls";
import {
  connectionStringWithoutSslMode,
  postgresPoolConfig,
  postgresTlsConfig,
} from "./db";

const TEST_CA_TEXT = "TESTONLY-CA-CERTIFICATE-FOR-UNIT-TESTS";
const TEST_CA = `-----BEGIN CERTIFICATE-----\n${TEST_CA_TEXT}\n-----END CERTIFICATE-----\n`;

type TestEnv = Record<string, string | undefined>;

const productionEnv = (overrides: TestEnv = {}): TestEnv => ({
  NODE_ENV: "production",
  ...overrides,
});

describe("postgresTlsConfig / postgresPoolConfig (fail-closed production TLS)", () => {
  let dir: string;
  let caPath: string;

  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), "jp-db-tls-"));
    caPath = path.join(dir, "ca.pem");
    writeFileSync(caPath, TEST_CA, "utf8");
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  // ── Production: strict TLS is mandatory ──────────────────────────────

  it("requires a CA certificate path in production", () => {
    expect(() => postgresTlsConfig(productionEnv())).toThrow(/CA certificate/i);
    expect(() => postgresTlsConfig(productionEnv({ POSTGRES_CA_CERT_PATH: undefined }))).toThrow(
      /CA certificate/i,
    );
  });

  it("throws a sanitized error when the CA file is missing or unreadable", () => {
    const badPath = path.join(dir, "does-not-exist.pem");
    let error: unknown;
    try {
      postgresTlsConfig(productionEnv({ DATABASE_CA_CERT_PATH: badPath }));
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message).toMatch(/CA certificate/i);
    // Error message must stay generic: no filesystem path or file contents leaked.
    expect(message).not.toContain(badPath);
    expect(message).not.toContain(TEST_CA_TEXT);
  });

  it("returns rejectUnauthorized:true and loads the CA bytes from DATABASE_CA_CERT_PATH", () => {
    const config = postgresTlsConfig(
      productionEnv({ DATABASE_CA_CERT_PATH: caPath }),
    ) as any;
    expect(config.rejectUnauthorized).toBe(true);
    expect(Buffer.isBuffer(config.ca)).toBe(true);
    expect(config.ca.toString("utf8")).toContain(TEST_CA_TEXT);
  });

  it("accepts POSTGRES_CA_CERT_PATH as an alias for the CA file", () => {
    const config = postgresTlsConfig(
      productionEnv({ POSTGRES_CA_CERT_PATH: caPath }),
    ) as any;
    expect(config.rejectUnauthorized).toBe(true);
    expect(config.ca.toString("utf8")).toContain(TEST_CA_TEXT);
  });

  it("keeps Node hostname verification enabled (no no-op checkServerIdentity)", () => {
    const config = postgresTlsConfig(
      productionEnv({ DATABASE_CA_CERT_PATH: caPath }),
    ) as any;
    expect(typeof config.checkServerIdentity).toBe("function");
    expect(config.checkServerIdentity).toBe(tls.checkServerIdentity);
    // The function we expose really does reject a mismatched hostname.
    const mismatch = tls.checkServerIdentity("wrong.example.com", {
      subject: { CN: "other.example.com" },
      subjectaltname: "DNS:other.example.com",
    } as any);
    expect(mismatch).toBeInstanceOf(Error);
  });

  it("fails closed in production when DATABASE_SSL=false", () => {
    expect(() =>
      postgresTlsConfig(
        productionEnv({ DATABASE_SSL: "false", DATABASE_CA_CERT_PATH: caPath }),
      ),
    ).toThrow(/not (allowed|permitted)/i);
  });

  // ── Local development: existing behavior is preserved ────────────────

  it("keeps dev behavior when DATABASE_SSL=false", () => {
    expect(postgresTlsConfig({ NODE_ENV: "development", DATABASE_SSL: "false" })).toBe(false);
    expect(postgresTlsConfig({ DATABASE_SSL: "false" })).toBe(false);
  });

  it("keeps dev behavior when no CA is configured", () => {
    expect(postgresTlsConfig({ NODE_ENV: "development" })).toEqual({
      rejectUnauthorized: false,
    });
    expect(postgresTlsConfig({})).toEqual({ rejectUnauthorized: false });
  });

  // ── Connection-string sslmode cannot downgrade the policy ────────────

  const poolEnv = (query: string, overrides: TestEnv = {}): TestEnv =>
    productionEnv({
      DATABASE_URL: `postgres://user:never-print-me@db.example.com:5432/jobpilot?${query}`,
      DATABASE_CA_CERT_PATH: caPath,
      ...overrides,
    });

  it.each(["disable", "prefer", "require"])(
    "strips sslmode=%s so a URL cannot downgrade the effective TLS config",
    (mode) => {
      const config = postgresPoolConfig(poolEnv(`sslmode=${mode}`)) as any;
      expect(config.connectionString).not.toMatch(/sslmode/i);
      expect(config.ssl.rejectUnauthorized).toBe(true);
      expect(Buffer.isBuffer(config.ssl.ca)).toBe(true);
      expect(config.ssl.ca.toString("utf8")).toContain(TEST_CA_TEXT);
    },
  );

  it("places the explicit ssl config after connectionString in the Pool config", () => {
    const config = postgresPoolConfig(poolEnv("sslmode=require")) as any;
    const keys = Object.keys(config);
    expect(keys).toContain("connectionString");
    expect(keys).toContain("ssl");
    expect(keys.indexOf("ssl")).toBeGreaterThan(keys.indexOf("connectionString"));
  });

  it("cannot bypass the CA requirement with sslmode=disable in production", () => {
    expect(() =>
      postgresPoolConfig(
        productionEnv({
          DATABASE_URL: "postgres://user@db.example.com:5432/jobpilot?sslmode=disable",
        }),
      ),
    ).toThrow(/CA certificate/i);
  });

  it("cannot bypass the CA requirement with sslmode=disable in POSTGRES_URL", () => {
    expect(() =>
      postgresPoolConfig(
        productionEnv({
          POSTGRES_URL: "postgres://user@db.example.com:5432/jobpilot?sslmode=disable",
        }),
      ),
    ).toThrow(/CA certificate/i);
  });

  it("strips other ssl-affecting URL parameters too", () => {
    const config = postgresPoolConfig(
      poolEnv("sslmode=require&sslrootcert=/etc/fake.pem&ssl=0"),
    ) as any;
    expect(config.connectionString).not.toMatch(/sslmode|sslrootcert|(?:^|[?&])ssl=/i);
    expect(config.ssl.rejectUnauthorized).toBe(true);
  });

  it("preserves unrelated query parameters while stripping sslmode", () => {
    const url = connectionStringWithoutSslMode(
      "postgres://u:p@h:5432/db?sslmode=disable&application_name=jp&connect_timeout=5",
    );
    expect(url).toContain("application_name=jp");
    expect(url).toContain("connect_timeout=5");
    expect(url).not.toMatch(/sslmode/i);
  });

  it("does not alter a connection string that has no ssl parameters", () => {
    const original = "postgres://u:p@h:5432/db?application_name=jp";
    expect(connectionStringWithoutSslMode(original)).toBe(original);
    expect(connectionStringWithoutSslMode(undefined)).toBeUndefined();
  });
});
