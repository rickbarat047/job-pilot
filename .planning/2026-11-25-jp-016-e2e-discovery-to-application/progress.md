# Progress Log — JP-016

## Session 2026-11-25

- Initialized isolated plan (autonomous mode).
- Launched two read-only audit subagents: (1) discovery-to-approval API/data flow, (2) worker/test infrastructure.
- Wrote phase skeleton to task_plan.md; no source files changed yet.

## 2026-11-25 continuation

- Completed both audits; wrote detailed findings to `findings.md` (API/data flow,
  worker seams, false-success fallback, non-idempotent results, env gates).
- Downloaded portable PostgreSQL 17.12 (EDB binaries) and initialized a local
  disposable cluster on 127.0.0.1:55432 with database `jobpilot_e2e`; applied
  migrations 0001 + 0003 (35 tables). No production database touched.
- Installed Playwright 1.49.0 as a devDependency and `test:e2e` npm script.
- Added env-gated fixture source adapter (`src/lib/sources/fixture.ts` + tests),
  registered it in `src/lib/sources/index.ts`; disabled by default, requires
  `E2E_ALLOW_FIXTURE=1` and `E2E_FIXTURE_JOBS` so `next dev` can use it safely.
- Built local stub server (`scripts/e2e/stub-server.mjs`) for deterministic AI
  responses and a fake employer form with explicit success text.
- Built `scripts/e2e/run.mjs` (stages A–G) and `scripts/e2e/fixtures.json`
  (three fixture jobs). Workflow transitions use real HTTP APIs; assertions use
  the disposable Postgres DB via `pg`.
- Added `.github/workflows/e2e.yml` (workflow_dispatch + weekly cron, postgres:17
  service, Playwright install, migrations, harness) and
  `docs/E2E_DISCOVERY_TO_APPLICATION.md`.
- Fixed failures found in the first local E2E attempt: production-mode rate
  limiting (switched harness to `next dev`), AI stub path (`/v1/chat/completions`),
  headless-shell requirement, and a duplicate-application false fallback (added
  third fixture job).
- Current verification: `npm test` 26 files / 172 passed / 3 skipped;
  `npm run typecheck` PASS. Full E2E rerun is blocked only on the Playwright
  chromium-headless-shell download being finalized locally.
- No commits or pushes for JP-016 yet.
