# Findings — JP-016

## Worker / test infrastructure audit (read-only, Verified)

- No Playwright dependency, config, tests, fake employer site, fixtures, or `test:e2e` script exist. No tests for claim/result routes.
- `scripts/browser-worker.mjs`:
  - Env `APP_URL`/`WORKER_TOKEN` required; token sent in `x-worker-token` and JSON bodies.
  - Job URL comes from `application_url` in the claim payload; ATS adapter chosen by substring of URL; unknown URLs use the generic adapter.
  - Browser=Playwright Chromium, screenshot to `os.tmpdir()/jobpilot-shots`, documents downloaded to never-cleaned temp dirs.
  - **False-success seam:** after clicking submit, if neither success text (`/thank you|application received|submitted|success|we.?ve received/i`) nor error text matches, it returns `applied` with message "assumed success" (`:431–439`). A real E2E must assert an explicit confirmation on the fake site and DB evidence.
  - Missing candidate info/documents do not hard-fail; generic adapter skips empty fields and adapters swallow download errors.
  - Crash before result POST leaves task `running`/locked until 10-minute stale-lock recovery; no transaction around claim/payload/result.
- `src/lib/worker-tasks.ts`:
  - Stale lock 10 min; claim uses conditional `UPDATE ... WHERE status='queued'` (safe against racing claims).
  - Claim payload preparation failure marks the already-claimed task `failed` but does not roll back the application state to `Approved`.
  - `recordWorkerResult()` has **no idempotency guard** and no `WHERE status='running'`; duplicate `applied` results create duplicate events/notifications and overwrite `applied_at`; a late duplicate `failed` can flip a completed task back to `queued`/`failed`.
  - Backoff: terminal when `attempts >= max_attempts`; retry `min(30, 2**attempts)` minutes.
- Auth: `worker-auth.ts` fail-closed in production; token via header/bearer/body; middleware skips CSRF on token endpoints.
- `workerIsOnline()` uses a 12h window; a crashed worker can still appear online for hours.
- `Dockerfile.browser-worker:15` omits `browser-worker-lib.mjs` although the worker imports it (unexercised by CI).
- Disposable Postgres precedent exists in `.github/workflows/backup.yml` (postgres:17 service + migrations via psql).
- CI has no E2E job; `npm test` is Vitest node-only (`src/**/*.test.ts`).

## Key test seams
- `APP_URL` unrestricted → local app origin is usable; must be guardrailed by the E2E harness.
- Fixture `job.application_url` can point to a local fake employer server → generic adapter.
- `STORAGE_DIR` and `DATABASE_URL`/`POSTGRES_URL` are configurable; non-production defaults must never touch production.
- Real browser run can spawn `node scripts/browser-worker.mjs` with `ONE_SHOT=1` against the local app and fake site (no page-injection refactor needed).

## API/data-flow audit — pending
