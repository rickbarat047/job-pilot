import { describe, expect, it, vi } from "vitest";
import { dispatchBrowserWorker } from "./worker-dispatch";

/**
 * GITHUB_API_URL is an E2E/staging-only test seam. It must never be able to
 * redirect a dispatch (and its Authorization header) to an arbitrary host,
 * and production must never honour it at all. No real network is used here.
 */
const TOKEN = "ghp_JP026_urlOverride_doNotLeak_7c1d";
const PATH =
  "/repos/rickbarat047/job-pilot/actions/workflows/browser-worker.yml/dispatches";

type Env = Record<string, string | undefined>;

function fetchSpy() {
  return vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(null, { status: 204 }));
}

async function attempt(env: Env) {
  const fetchImpl = fetchSpy();
  const result = await dispatchBrowserWorker({
    env: { GITHUB_WORKER_DISPATCH_TOKEN: TOKEN, ...env },
    fetchImpl,
    sleep: async () => {},
  });
  return { result, fetchImpl };
}

describe("GITHUB_API_URL override - accepted loopback endpoints", () => {
  it("posts workflow dispatch to an overridden local API URL (http + path prefix)", async () => {
    const { result, fetchImpl } = await attempt({
      GITHUB_API_URL: "http://127.0.0.1:4599/v1",
    });
    expect(result.ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith(
      `http://127.0.0.1:4599/v1${PATH}`,
      expect.any(Object),
    );
  });

  it("accepts a localhost HTTPS override as well as HTTP", async () => {
    const http = await attempt({ GITHUB_API_URL: "http://localhost:3001" });
    expect(http.result.ok).toBe(true);
    expect(http.fetchImpl).toHaveBeenCalledWith(`http://localhost:3001${PATH}`, expect.any(Object));

    const https = await attempt({ GITHUB_API_URL: "https://localhost:8443/base/" });
    expect(https.result.ok).toBe(true);
    expect(https.fetchImpl).toHaveBeenCalledWith(`https://localhost:8443/base${PATH}`, expect.any(Object));
  });

  it("accepts the IPv6 loopback address", async () => {
    const { result, fetchImpl } = await attempt({ GITHUB_API_URL: "http://[::1]:4599" });
    expect(result.ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledWith(`http://[::1]:4599${PATH}`, expect.any(Object));
  });

  it("sends the same run-details request body to an overridden endpoint", async () => {
    const { result, fetchImpl } = await attempt({ GITHUB_API_URL: "http://127.0.0.1:4599" });
    expect(result.ok).toBe(true);
    const init = fetchImpl.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(String(init.body))).toEqual({ ref: "main", return_run_details: true });
  });
});

describe("GITHUB_API_URL override - production rejection", () => {
  it("rejects any override in production without calling fetch or leaking the token", async () => {
    const { result, fetchImpl } = await attempt({
      NODE_ENV: "production",
      GITHUB_API_URL: "http://127.0.0.1:4599",
    });
    expect(result.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain(TOKEN);
    expect(result.error).toMatch(/production/i);
  });

  it("rejects a production override even when the host is the real GitHub API", async () => {
    const { result, fetchImpl } = await attempt({
      NODE_ENV: "production",
      GITHUB_API_URL: "https://api.github.com",
    });
    expect(result.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("GITHUB_API_URL override - rejection of unsafe values", () => {
  const unsafe = [
    "https://evil.example.test",
    "http://localhost.evil.test",
    "http://127.0.0.1.evil.test",
    "http://127.0.0.2:4599",
    "http://0.0.0.0:4599",
    "http://[::ffff:127.0.0.1]:4599",
    "http://user:pass@127.0.0.1:4599",
    "https://token@127.0.0.1",
    "ftp://127.0.0.1:4599",
    "file:///etc/passwd",
    "not a url",
    "://127.0.0.1",
  ];

  it.each(unsafe)("rejects %s without sending a request", async (apiUrl) => {
    const { result, fetchImpl } = await attempt({ GITHUB_API_URL: apiUrl });
    expect(result.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain(TOKEN);
    expect(JSON.stringify(result)).not.toContain(apiUrl);
  });

  it("uses the real GitHub endpoint when no override is set (even with empty env value)", async () => {
    const unset = await attempt({});
    expect(unset.result.ok).toBe(true);
    expect(unset.fetchImpl.mock.calls[0][0]).toBe(`https://api.github.com${PATH}`);

    const empty = await attempt({ GITHUB_API_URL: "" });
    expect(empty.result.ok).toBe(true);
    expect(empty.fetchImpl.mock.calls[0][0]).toBe(`https://api.github.com${PATH}`);
  });
});
