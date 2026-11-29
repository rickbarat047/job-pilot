import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import tls from "node:tls";
import { postgresTlsConfig } from "./db";

const OPENSSL_BIN =
  process.env.OPENSSL_BIN ||
  "C:\\Users\\rickb\\AppData\\Local\\Temp\\opencode\\git-portable\\PortableGit\\usr\\bin\\openssl.exe";

const describeLive = process.env.RUN_TLS_HANDSHAKE_TESTS === "1" ? describe : describe.skip;

let dir = "";
let caPath = "";
let serverCert = "";
let serverKey = "";
let otherCaPath = "";

function openssl(args: string[]) {
  const result = spawnSync(OPENSSL_BIN, args, { encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr || "openssl failed");
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "jp-db-tls-"));
  caPath = join(dir, "ca.crt");
  const caKey = join(dir, "ca.key");
  openssl(["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", caKey, "-out", caPath, "-days", "1", "-subj", "/CN=JobPilot Test CA"]);

  const serverCsr = join(dir, "server.csr");
  serverCert = join(dir, "server.crt");
  serverKey = join(dir, "server.key");
  openssl(["req", "-newkey", "rsa:2048", "-nodes", "-keyout", serverKey, "-out", serverCsr, "-subj", "/CN=localhost"]);
  const ext = join(dir, "server.ext");
  writeFileSync(ext, "subjectAltName=DNS:localhost,IP:127.0.0.1\n");
  openssl(["x509", "-req", "-in", serverCsr, "-CA", caPath, "-CAkey", caKey, "-CAcreateserial", "-out", serverCert, "-days", "1", "-extfile", ext]);

  otherCaPath = join(dir, "other-ca.crt");
  const otherKey = join(dir, "other-ca.key");
  openssl(["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", otherKey, "-out", otherCaPath, "-days", "1", "-subj", "/CN=Untrusted CA"]);
});

afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

function startTlsServer(port: number): Promise<tls.Server> {
  const server = tls.createServer({
    cert: readFileSync(serverCert),
    key: readFileSync(serverKey),
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}

function connect(port: number, options: tls.ConnectionOptions): Promise<{ ok: true } | { ok: false; error: string }> {
  return new Promise((resolve) => {
    const socket = tls.connect({ host: "127.0.0.1", port, servername: "localhost", ...options }, () => {
      socket.end();
      resolve({ ok: true });
    });
    socket.on("error", (error) => resolve({ ok: false, error: error.message }));
  });
}

describeLive("PostgreSQL TLS handshake with disposable local CA", () => {
  it("production TLS config requires a CA and enables verification", () => {
    const config = postgresTlsConfig({
      NODE_ENV: "production",
      DATABASE_CA_CERT_PATH: caPath,
    } as Record<string, string | undefined>);
    const ssl = config as { rejectUnauthorized?: boolean; ca?: unknown; checkServerIdentity?: unknown };
    expect(ssl.rejectUnauthorized).toBe(true);
    expect(Buffer.isBuffer(ssl.ca)).toBe(true);
    expect(typeof ssl.checkServerIdentity).toBe("function");
  });

  it("accepts a certificate signed by the configured CA with matching hostname", async () => {
    const port = 46001;
    const server = await startTlsServer(port);
    try {
      const result = await connect(port, { ca: readFileSync(caPath), rejectUnauthorized: true });
      expect(result.ok).toBe(true);
    } finally {
      server.close();
    }
  });

  it("rejects an untrusted certificate", async () => {
    const port = 46002;
    const server = await startTlsServer(port);
    try {
      const result = await connect(port, { ca: readFileSync(otherCaPath), rejectUnauthorized: true });
      expect(result.ok).toBe(false);
    } finally {
      server.close();
    }
  });

  it("rejects a hostname mismatch", async () => {
    const port = 46003;
    const server = await startTlsServer(port);
    try {
      const result = await connect(port, {
        ca: readFileSync(caPath),
        rejectUnauthorized: true,
        servername: "wrong.example.test",
      });
      expect(result.ok).toBe(false);
    } finally {
      server.close();
    }
  });

  it("fails closed when production has no CA configured", () => {
    expect(() =>
      postgresTlsConfig({ NODE_ENV: "production" } as Record<string, string | undefined>),
    ).toThrow();
  });
});
