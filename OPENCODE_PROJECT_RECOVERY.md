# JobPilot AI — OpenCode Project Recovery

Recovery baseline created after OS reinstall / fresh OpenCode install. All statements below are
marked **Verified** (directly inspected or command output in this session) or **Assumption**
(inferred; not confirmed). Secrets are never recorded here.

## A. Project overview

**Verified.** JobPilot AI is a premium AI-assisted career platform for job seekers in India.
Next.js 16.4.3 App Router (React 19, TypeScript, Tailwind 4, Turbopack), custom auth (scrypt +
opaque session tokens in HttpOnly cookies), dual database provider (SQLite via `node:sqlite`
locally; PostgreSQL via `pg` + `DATABASE_URL` in production), Supabase Storage for documents,
DeepSeek-compatible AI provider (`AI_API_KEY`), GitHub Actions for CI/scheduling/browser worker,
and Vercel deployment. A Python Playwright worker (`worker/automation.py`) plus a Node worker
(`scripts/browser-worker.mjs`) handle automation. Applications are approval-first.

Verified routes include landing, `/login`, `/register`, `/onboarding`, `/dashboard`, `/jobs`,
`/applications`, `/companies`, `/interviews`, `/automation`, `/profile`, `/cv-builder`,
`/settings`, `/mobile-home`, `/admin/users`, and ~55 `/api/*` handlers.

**Verified product direction:** premium, minimal, professional emerald/green identity;
`DESIGN_SYSTEM.md`, `REDESIGN_PLAN.md`, `DESIGN_AUDIT.md` are the design references.

## B. Previous developer's instructions — handoff discovery

**Verified — there is no single file named `CODEX.md`, `HANDOFF.md`, `CLAUDE.md`, or
`GEMINI.md`, and no such filename in Git history (all branches, including `recovery/main`).
A recursive search for "Codex/OpenCode/handoff" found no dedicated handoff file.** The handoff
is a *chain of recovery documents* left by successive agents:

| File (all Verified) | Role in handoff |
|---|---|
| `docs/RECOVERY_PROGRESS.md` | Baseline + browser-worker recovery history + DB Batch 1 summary |
| `docs/RECOVERY_AUDIT.md` | Repository audit: issues **JP-001…JP-014**, health score 72/100, fixes JP-005 → JP-006 → JP-002 → JP-003 → JP-007 |
| `docs/DB_AUTH_AUDIT.md` | Database/auth audit: issues **DB-001…DB-012**, "Exact recovery sequence" (section 17) |
| `docs/DB_RECOVERY_PROGRESS.md` | DB Batch 1 implementation record (DB-001/002/007/008/012) |
| `docs/DB_BATCH1_CODE_REVIEW.md` | Review of Batch 1 |
| `docs/DB_BATCH1_DEPLOYMENT_PREFLIGHT.md`, `docs/DB_BATCH1_PRODUCTION_PREFLIGHT.md` | Read-only production preflight; manual Q1–Q10 SQL + migration CLI steps |
| `docs/PUSH_SUBSCRIPTIONS_SECURITY_REVIEW.md`, `docs/PUSH_SUBSCRIPTIONS_RLS_PROGRESS.md` | Design of migration `0004` (default-deny RLS, no `auth.uid()`) |
| `docs/DB_BATCH1_FINAL_APPROVAL.md` | **Latest/most complete handoff.** Verdict: "READY FOR STAGING, BLOCKED FOR PRODUCTION"; 7 ordered manual next steps; ends with **STOP** |
| `TODO.md` | Feature status (39 completed items); notes 4 items blocked on user credentials |

**Exact instructions from the latest handoff (Verified, `DB_BATCH1_FINAL_APPROVAL.md` §5):**
run read-only role/RLS/grant SQL against production; confirm DB + Storage backup; verify
`supabase migration list --remote`; `supabase db push --remote --dry-run`; apply `0003` + `0004`;
post-migration read-only verification; commit/push/deploy per preflight plan. **No production changes
were made by the previous agent, and it explicitly stopped awaiting production evidence/approval.**

**Verified — the earlier `RECOVERY_AUDIT.md` prescribes the repair order** JP-005 → JP-006 →
JP-002 → JP-003 → JP-007, then E2E verification with a dedicated test account.

## C. Current implementation status

### Completed (Verified in code)
- Auth, sessions, permissions/autonomy, CV upload + OCR, matching, tailoring, documents.
- Production hardening in commits `f931c45` / `a6689a5`: login `assertSameOrigin`, missing-Origin
  rejection, Upstash distributed rate limiting, `src/middleware.ts`, SSRF protections (`src/lib/sources/http.ts`).
  **This supersedes stale audit claims DB-004, DB-005, DB-009, DB-010.**
- Uncommitted working-tree changes (must not be discarded): `src/lib/db.ts` (`resolveProvider()`
  fail-closed; placeholder-aware `toPgPlaceholders()` = JP-002/DB-006), `src/lib/storage.ts`
  (`resolveStorageProvider()` fail-closed + traversal fix = DB-012), `src/lib/bootstrap.ts`
  (no duplicate `push_subscriptions`), `scripts/setup-supabase.js` (no `DROP SCHEMA` = JP-005/DB-008),
  `docs/RECOVERY_PROGRESS.md`.
- New migrations `supabase/migrations/0003_push_subscriptions.sql` and
  `0004_push_subscriptions_rls.sql` (committed at `c0785ef`), with static tests.
- New config tests: `db-config.test.ts`, `storage-config.test.ts`, `schema-consistency.test.ts`,
  `push-subscriptions-rls.test.ts`. The audit recommended runtime tests that `getSqlite()` applies
  the full schema and that bootstrap is idempotent are **not** present (Verified by file list).

### Partially completed / blocked on the operator (Verified)
- Production migration `0003`/`0004` **not applied**; production DB role compatibility, backup,
  and migration history **UNVERIFIED**. This needs credentials/manual access; cannot be done here.
- E2E journeys A–J in `RECOVERY_AUDIT.md` §6 were never executed — no dedicated test account.

### Genuinely still open (Verified by reading current code)
- **JP-003 — FIXED this session.** `src/app/api/health/route.ts` now probes frontend, database,
  authentication, storage, AI, worker and email config, derives `status: ok|degraded|error`,
  returns 503 only for a dead database, and logs the real status. Runtime check confirmed:
  HTTP 200, `{"status":"degraded","database":"ok","worker":"offline",...}`.
- **JP-001 / JP-008 — FIXED by remote PR #2** (merged `6c94643`, integrated into this push):
  `package.json` now uses `eslint src` with `eslint.config.mjs`; CI now runs lint + build.
  Verified locally: `npm run lint` exit 0 (0 errors, 26 pre-existing warnings), build PASS.
- **JP-004/JP-014** `src/lib/ai/tailor.ts`, `src/app/api/profile/ai-assist-cv/route.ts`: silent
  deterministic fallback; swallowed AI errors (`catch {}`).
- **DB-011** `src/lib/rate-limit.ts` `clientIp()` trusts `x-real-ip`/last `x-forwarded-for` entry.
- **DB-003** broad `0002_rls.sql` `auth.uid()` mismatch is documented, not fixed (architectural).
- Next.js 16.4.3 reported a security advisory on first `npm run build` (framework asks for a
  `next upgrade --agent=security`); retry build succeeds. No upgrade performed.

## D. Current technical condition (baseline, this session)

- `node v26.13.1`; `npm 11.20.0`; `node_modules` was **missing** after the OS reinstall;
  installed with `npm ci` from `package-lock.json` (287 packages). PowerShell `npm.ps1` is blocked
  by execution policy; commands were run with `Set-ExecutionPolicy -Scope Process Bypass`.
- `npm run typecheck`: **PASS** (0 errors).
- `npm test`: **PASS** — 21 files, 118 passed, 3 skipped (the 3 `it.skip` PG runtime tests).
- `npm run build`: **PASS on retry** (first run stopped by the Next.js security nudge; second
  run exit 0). Non-fatal warnings: `pdfjs-dist` ESM externalization; dynamic-filesystem tracing
  in `db.ts`/`storage.ts`; `middleware` convention deprecated in favor of `proxy`.
- `npm run lint`: **FAIL** (JP-001).
- Git: branch `main` at `c0785ef`, tracking `origin/main`. Also local `recovery/main` at `633ba31`.
  Uncommitted user work preserved (5 modified files); untracked audit/recovery docs and 4 test files.
- `.env` exists locally with all application secrets; names only were inspected. `DATABASE_URL`
  is absent locally → SQLite dev mode (expected). Required production vars per docs:
  `DATABASE_URL`, `SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
  `AI_API_KEY`, `CRON_SECRET`, `WORKER_TOKEN`, `APP_URL`, Upstash rate-limit vars, VAPID keys.

## E. Important files

- `src/lib/db.ts`, `src/lib/storage.ts`, `src/lib/bootstrap.ts`, `src/lib/schema.ts` — providers/schema.
- `src/lib/auth.ts`, `src/middleware.ts`, `src/lib/rate-limit.ts` — auth/security boundary.
- `src/app/api/health/route.ts` — monitoring endpoint (next task).
- `supabase/migrations/0001…0004*.sql` — authoritative production schema/RLS.
- `docs/RECOVERY_AUDIT.md` (JP list), `docs/DB_AUTH_AUDIT.md` (DB list),
  `docs/DB_BATCH1_FINAL_APPROVAL.md` (latest handoff), `TODO.md`, `DESIGN_SYSTEM.md`.
- `.github/workflows/{ci,health-check,worker,browser-worker,backup}.yml`.

## F. Next steps (priority order)

1. **JP-003 — DONE.** Component statuses + honest overall status + 11 new tests + runtime check.
2. **JP-001 + JP-008 — DONE** by remote PR #2 (ESLint config + CI build step); verified locally.
3. **JP-004/JP-014** — surface deterministic AI fallback in UI/API, log swallowed errors. *(next task)*
4. **DB-011** — validate/derive client IP instead of trusting spoofable headers.
5. **Operator-only (blocked here)** — production read-only checks, backup verification,
   apply migrations 0003/0004, commit/push/deploy per `DB_BATCH1_FINAL_APPROVAL.md`, then E2E A–J.
6. **DB-003** — architectural decision: keep documented app-level isolation or adopt Supabase Auth.

## G. Important constraints

- Do not reset/clean/revert/overwrite existing work; preserve uncommitted Batch 1 changes.
- Do not run migrations, modify production data, commit, push, or deploy without explicit approval.
- Never print secrets; report env **names** only.
- Preserve architecture, routes, auth, design system (emerald/premium), approval-first automation.
- Never fabricate qualifications, listings, match scores, or application submissions.
- `AGENTS.md`: read `node_modules/next/dist/docs/` before writing Next.js code (done: Route Handlers guide).

## H. Change log

- 2026-11-21: Created this recovery document; installed dependencies; established baseline;
  verified handoff chain; no application source files changed yet.
- 2026-11-21 — Phase A (JP-003): modified `src/app/api/health/route.ts`; restored tracked
  `src/app/api/health/route.test.ts` (accidentally overwritten, then recovered via git) and
  updated its assertion to the new contract; added `src/app/api/health/route.degraded.test.ts`
  (11 tests). Verified: typecheck PASS; health tests 12/12; full suite 129 passed / 3 skipped
  (was 118/3); `npm run build` PASS; live GET /api/health HTTP 200 with degraded status and
  database ok. No commit/push/deploy; prior uncommitted work preserved.
  **Exact next task at that point:** JP-001 (broken `next lint`) + JP-008 (no build step in `ci.yml`).
- 2026-11-21 — GitHub push: created commits `36b03f7` (DB Batch 1) and `9fd30a7` (recovery +
  JP-003). Initial push was rejected because remote `main` had advanced via PR #2; fetched,
  merged `origin/main` (`04bedbd`, resolving the `db.ts` conflict in favor of
  `resolveProvider()`), and pushed successfully. Verified merged tree: typecheck PASS,
  lint exit 0 (0 errors / 26 warnings), 129 tests passed / 3 skipped, build PASS.
  A final documentation commit `c9052d2` was then pushed; verified local `HEAD` ==
  `origin/main` == `c9052d2`, working tree clean at that point.
- 2026-11-22 — Browser worker investigation and fix (user request: "i checked on github it says
  the browser worker is not working ..can you fix it for me please"). Root cause confirmed from
  GitHub/Vercel evidence: the `WORKER_TOKEN` was rotated on 2026-11-14 at 10:13Z in both GitHub
  Actions and Vercel, but the live Vercel deployment was built at 08:29Z with the OLD value, so
  runs #43–#69 failed with `401 Invalid worker token.`. Our Nov 21 deployments picked up the
  rotated env var and run #70 succeeded, so the red streak is already resolved. Two remaining
  product issues fixed in code (user chose "Fix both"): (1) any failed task/result-post is now a
  real CI failure and an empty queue is logged explicitly; (2) one-shot scheduled runs no longer
  post an offline heartbeat, and `workerIsOnline()` now uses a configurable 12h window
  (`WORKER_ONLINE_WINDOW_MS`) instead of 90 seconds, so browser apply is not paused between
  GitHub's throttled 4–8h runs. Files: `scripts/browser-worker-lib.mjs`,
  `scripts/browser-worker.mjs`, `src/lib/automation.ts`,
  `src/lib/browser-worker.test.ts`, new `src/lib/automation.worker-online.test.ts`.
  Verified TDD red→green; `npm test` 139 passed / 3 skipped (23 files); typecheck PASS; lint
  0 errors / 26 pre-existing warnings; build PASS on retry (Next.js security nudge). No commit,
  push, deploy, secret change, or production data change made for this fix.
- 2026-11-24 — Next.js security upgrade (user: "no need to run in a separate worktree..use the
  current one please..and when done please make sure all changes gets applied on the live site
  and github also"). Duplicate checks: no equivalent local/remote branch or open PR (only PR #1,
  Vercel Analytics). Upgraded `next` 16.4.3 → **16.4.6** (`package.json`, `package-lock.json`)
  using the exact security-target version, and set `experimental.agentUpgrade: "security"` in
  `next.config.ts`. Verified with Node 26.13.1: `next --version` 16.4.6; typecheck PASS;
  139 tests passed / 3 skipped; lint 0 errors / 26 pre-existing warnings; build PASS with no
  security nudge. Telemetry `report-agent-upgrade ... success` submitted.
  **Exact next task:** JP-004/JP-014 (honest AI fallback UI + error logging), then DB-011
  (spoofable client IP). Operator-only production migration steps remain in
  `docs/DB_BATCH1_FINAL_APPROVAL.md`.
 - 2026-11-25 — JP-015 (database backup and restore reliability). Root cause verified from
   the weekly workflow logs and secret metadata: `DATABASE_URL` is not configured as a
   GitHub Actions secret, and the old `scripts/backup-db.mjs` silently fell back to a
   non-existent SQLite file. Production itself uses Supabase PostgreSQL (Vercel env
   metadata only; no values read). Replaced the backup path with PostgreSQL-only helpers
   (`scripts/backup-lib.mjs`), a secure `pg_dump` script (`scripts/backup-db.mjs`), an
   isolated restore verifier (`scripts/verify-backup.mjs`) and a redesigned
   `.github/workflows/backup.yml` with a fail-closed production job plus a disposable
   Postgres service that seeds data, backs it up and restores it into a second database.
   TDD RED→GREEN for 28 tests (24 library + 4 CLI). Fresh local verification: `npm test`
   25 files / 167 passed / 3 skipped; typecheck PASS; lint 0 errors / 26 pre-existing
   warnings; build PASS with 5 pre-existing warnings. Code committed as `f9357cc` and
   pushed for workflow validation. GitHub Actions run `45650808073` (commit `ddd0d6c`)
   produced real evidence: `pg_dump 18.7` backed up a seeded PostgreSQL database to
   `jobpilot-backup-2026-11-25T16-06-09-549Z.dump` (74,647 bytes, sha256
   `017e6a343cf96c5c974d4847c573f7f7ce6fcb44665f9fe47f9d917ac5a58932`), and the
   isolated restore into a different `postgres:17` database passed all 13 essential
   table checks, the migration-added `push_subscriptions` object, all 13 row-count
   checks and clean re-application of migrations 0001 and 0003. Two CI-only fixes were
   needed and verified: explicit `--dbname` for `pg_restore`, and aligning the disposable
   server with the runner's newer `pg_dump` client. The production backup job correctly
   failed closed because `DATABASE_URL` is still not a GitHub secret — **manual action
   required before production backups can succeed**. Final local verification after all
   changes: `npm test` 25 files / 168 passed / 3 skipped; typecheck PASS; lint 0 errors /
   26 pre-existing warnings; `npm run build` exit 0.
 - 2026-11-26 — JP-016 (E2E discovery → real browser application). Added a genuine end-to-end
   harness under `scripts/e2e/` plus an env-gated fixture source adapter
   (`src/lib/sources/fixture.ts`, disabled by default), a localhost-only AI/fake-employer
   stub (`scripts/e2e/stub-server.mjs`), fixtures and a real Playwright browser-worker run.
   A disposable local PostgreSQL 17.12 cluster (`127.0.0.1:55432`, `jobpilot_e2e`, migrations
   0001 + 0003) was used; **no production data, credentials, sites, AI keys or emails**.
   Workflow transitions went through the real HTTP APIs (register, discovery, tailor, approve,
   heartbeat, submit); only fixture seeding wrote directly to the DB. Final E2E run:
   **27/27 checks passed**, including real browser submission with explicit confirmation
   and DB evidence (`state=Applied`, `applied_at`, `browser` method, `application.submitted_browser`
   event, succeeded task, succeeded discovery run), plus failure cases (401 unauthenticated
   claim, 400 premature submit, duplicate-result non-idempotency documented, AI fallback
   after stub shutdown). Known defects observed but not silently fixed: duplicate worker
   results are non-idempotent, and the worker's "assumed success" seam still exists.
   Added `npm run test:e2e` and `.github/workflows/e2e.yml` (postgres:17, Playwright, weekly
   + manual trigger). Final verification: `npm test` 26 files / 172 passed / 3 skipped;
   typecheck PASS; lint 0 errors / 26 pre-existing warnings; build PASS; E2E 27/27.
   Documentation: `docs/E2E_DISCOVERY_TO_APPLICATION.md`. No commit, push or deploy made.
 - 2026-11-26 � JP-017 (browser submission reliability). Fixed all three defects identified by the JP-016 E2E report. (1) `scripts/browser-worker.mjs` + `scripts/browser-worker-lib.mjs`: added `classifySubmissionResult()`; explicit employer confirmation is the only path to `applied`, while validation errors, CAPTCHA/no submit button, timeout after click, and unknown pages map to `manual_required`; the old "assumed success" branch was removed. (2) New `src/lib/worker-result.ts` rewrites `recordWorkerResult()` with a database transaction and a conditional `UPDATE automation_tasks ... WHERE status IN ('running','queued')` atomic gate; duplicate/terminal callbacks return `{duplicate:true,status:'duplicate'}` without events, notifications or state changes, and `next_run_at` is always non-NULL for Postgres NOT NULL. Result route now imports this module. (3) `src/lib/automation.ts` replaces the 12h window with a documented 30m lease (10m cron + 10m job timeout + grace) and `workerStatusSnapshot()` exposing `online`, `recentlySeen`, `processing`, `leaseExpiresAt`; heartbeat parsing now handles both Postgres `timestamptz` Date values and SQLite ISO strings. Worker posts processing heartbeats; one-shot shutdown does not falsely report offline; auth failures still fail CI. `.github/workflows/e2e.yml` now runs on push/PR to main plus schedule and uploads failure screenshots/logs. Fake employer validates name/email and has an ambiguous-response mode; ambiguous submissions can no longer become Applied. Verification: `npm ci` exit 0; `npm test` 29 files / 197 passed / 3 skipped; typecheck PASS; lint 0 errors / 26 pre-existing warnings; build exit 0; `npm run test:e2e` 30/30 checks passed with real Playwright submit, DB evidence, 401 claim, 400 approval bypass, idempotent duplicate callback and AI fallback. No production DB/credentials/sites/AI/email used; no secrets printed.

- 2026-11-26 � JP-017 GitHub Actions validation: push of `7ae8d4f` to `main` auto-triggered the E2E workflow (`45762714719`, event `push`, head `7ae8d4fdc62d9484ecacb6dfcadaadc93711dbc3`). Job `e2e` completed successfully in 1m23s (conclusion `success`), including disposable Postgres service, Playwright install, migrations 0001+0003, and `node scripts/e2e/run.mjs` with 30/30 checks. Failure-evidence upload step was skipped because the run passed. This satisfies the requirement that JP-017 not be declared complete on local tests/build alone.

- 2026-11-26 � JP-018 (critical profile/data security audit). Read-only audits confirmed concrete reachable issues: `public.users` had no RLS while `scripts/setup-supabase.js` granted ALL on the public schema to PUBLIC (password hashes readable via anon PostgREST); CV uploads were written before validation; orphaned CV files survived account deletion; document GET lacked `Cache-Control: private, no-store`; worker heartbeat duplicated the token into the JSON body; `clientIp()` trusted spoofable proxy headers; `authenticate()` skipped password verification for unknown users (timing oracle); `createSession()` did not rotate an existing session (fixation). Fixes: added `supabase/migrations/0005_rls_hardening.sql` (default-deny RLS + anon/authenticated revoke on users, company_career_pages, worker_status, app_meta, company_reviews), hardened `scripts/setup-supabase.js` (no broad grant; applies 0001�0005 in order), added `src/lib/documents/upload-validation.ts` (PDF/DOCX allowlist, magic bytes, MIME/extension agreement, 10MB cap) wired into `src/app/api/profile/route.ts` BEFORE writing with failure cleanup and generic errors, made account deletion remove CV files/rows, added no-store cache header, removed worker token from heartbeat body, gated proxy-header trust behind `TRUST_PROXY_HEADERS=1`, pruned rate-limit buckets, added dummy-hash verification and session rotation. TDD RED?GREEN for upload validation (7), RLS/setup (4), account/document/worker-token (40), plus auth/rate-limit security tests. Fresh full verification: `npm ci` PASS; typecheck PASS; lint 0 errors / 26 pre-existing warnings; `npm test` 36 files / 232 passed / 3 skipped; `npm run build` PASS. No production DB, data, credentials, secrets, employers or emails used; migration 0005 was authored only, not applied to production. Residual risks: migration must be applied by an operator; service-role bypass is intentional; cleanup covers uploaded_resumes but not all generated documents; some claim/result bodies still carry worker token; schema drift remains partially documented.

- 2026-11-26 — JP-019 (production security closeout): enforced header-only worker authentication (body token rejected everywhere; worker claim/result bodies cleaned); hardened DOCX upload validation to parse OOXML structure (128 entries / 60MB / 200:1 limits, ZIP traversal/encryption rejected, 35/35 tests); validated RLS migration 0005 on disposable PostgreSQL with Supabase-like roles (12/12) and wrote `docs/RLS_0005_OPERATOR_RUNBOOK.md` plus a CI validation step; completed account-data cleanup across resumes, resume versions and application documents (8/8 security tests); dependency audit now 0 vulnerabilities after minimal dev-only updates (playwright 1.65.1, minimatch fix), documented in `docs/DEPENDENCY_AUDIT.md`. Full verification: `npm ci` exit 0 (0 vulns), typecheck 0, lint 0 errors / 26 pre-existing warnings, `npm test` 39 files / 274 passed / 8 skipped, `npm run test:e2e` 30/30 after installing Playwright 1.65.1 browsers, `npm run build` exit 0. No production DB/data/secrets/migrations/deployments/real applications/emails; migration 0005 requires authorized operator with verified backup evidence.

- 2026-11-26 — JP-020 (worker reliability, security and monitoring recovery). Inspected actual workflows/worker code/CI history before changes. Root causes: browser-worker CI pinned Playwright 1.49.0 while lockfile resolves 1.65.1 and browser cache key ignored lockfile; claim request still serialized WORKER_TOKEN in JSON body although server is header-only; health-check gated only on HTTP 200 so a JSON status: degraded/worker: offline response was false-green; GitHub scheduler delays */10 cron to hours, which is external and cannot be fixed by a longer lease. Fixed workflow to 
pm ci + cache key hashFiles('package-lock.json'), removed claim body token, and made health-check JSON-aware with explicit degraded/error/malformed/timeout failure. Verified: npm ci 0; npm audit 0 vulnerabilities; typecheck 0; lint 0 errors/26 warnings; npm test 40 files/280 passed/8 skipped; npm run test:e2e 30/30 (after restarting local disposable Postgres); build 0. New regression suite src/lib/jp020-security.test.ts 6/6. No production DB/secret/migration/deploy, no push/deploy. Operator-only: GitHub UI checks for workflow enablement/default branch/approval gates/scheduler throttling; migration 0005 remains blocked on verified production backup and isolated restore; app DB role must be owner/superuser. Do not claim production readiness from CI alone.

## JP-021 final evidence
- Root cause: GitHub scheduled worker cron */10 throttled to 3.27-10.9h gaps; one-shot exits and lease goes stale, so health reports offline. Not a lease-tuning problem.
- Fix: long-lived `scripts/persistent-worker.mjs` with heartbeat renewal (idle and processing), bounded backoff, graceful SIGTERM drain, lease-loss handling, idempotent results, header-only token; fixed `Dockerfile.browser-worker` (Playwright 1.65.1, both scripts, non-root) and added `fly.toml` + `docs/WORKER_DEPLOYMENT.md`.
- Verification: npm ci 0, npm audit 0 vulnerabilities, typecheck 0, lint 0 errors/26 warnings, npm test 41 files 302 passed/8 skipped, test:e2e 30/30, build 0.
- Remaining operator-only: create Fly app, set APP_URL/WORKER_TOKEN secrets, fly deploy, verify /api/automation/worker for 24-48h, then optionally remove browser-worker.yml schedule; no production migration/backup changes.

- 2026-11-27 � JP-022 (free-first native Windows persistent worker). Strict ?0 strategy: no Fly/Railway/paid hosting/WSL/Docker Desktop/Vercel changes. Added native Windows Task Scheduler scripts (`scripts/windows/install-worker.ps1`, `start-worker.ps1`, `stop-worker.ps1`, `uninstall-worker.ps1`, `worker.env.example`) and `docs/WINDOWS_WORKER_SETUP.md`; scripts are dry-run/inert � nothing was registered or started on this PC. Local secrets file is git-excluded and ACL'd, never printed. Fixed `src/app/api/automation/worker/route.ts` GET so textual status/processing derive from the lease (expired lease now reports offline, not stale "online"); `src/lib/worker-status-route.test.ts` 4/4 GREEN. Added `docs/ORACLE_ALWAYS_FREE_RESEARCH.md` (research only, no provisioning; 2 OCPU/12GB ARM A1.Flex, ARM capacity/PayGo risks) and aligned `Dockerfile.browser-worker` to Playwright 1.65.1 (optional path only). Full verification: npm ci 0 (0 vulns), npm audit 0, typecheck 0, lint 0 errors/26 warnings, npm test 42 files 306 passed/8 skipped, npm run test:e2e 30/30, build 0. No production DB/secrets/migrations/real applications; Task Scheduler scripts intentionally not registered. Operator must run install script manually when approved.

- 2026-11-27 � JP-023 isolated local staging: added `src/lib/staging-guard.ts` (6 tests), `scripts/staging/run-local-staging.mjs` and `docs/LOCAL_STAGING_WORKFLOW.md`. Dedicated disposable local Postgres DB `jobpilot_staging`; fixture source + fake employer; staging-only worker token; persistent worker `MAX_TASKS=1` proof 11/11 through real local API/DB (Applied, one event, task succeeded, lease/health offline after shutdown). Full verification: npm ci/audit/typecheck/lint/test/test:e2e/build all exit 0 (312 passed/8 skipped; E2E 30/30). No production access, no Task Scheduler registration, no push/deploy.

- 2026-11-27 — JP-024: hardened the JP-023 local staging runner before operator use.
  Root causes fixed: personal hard-coded PostgreSQL path; runner used its own
  partial local-only check instead of the authoritative staging guard; child
  processes inherited the full environment (possible production credentials);
  destructive TRUNCATE lacked exact DB-name/host verification; worker exit code
  was checked before the process exited. Implemented portable psql/createdb/
  pg_isready discovery via PATH or PG_BIN, authoritative `assertStagingConfig()`
  plus allowlisted `restrictedStagingEnv()`, fail-safe database checks (exact
  `jobpilot_staging` name, localhost host after CIDR strip, local DATABASE_URL),
  wait-for-worker-exit, SIGINT/SIGTERM cleanup and guaranteed temp-storage removal.
  Staging proof 15/15 PASS locally (config guard, PG discovery, exact DB/host
  checks, seed, fake employer, app health degraded with worker offline, worker
  online heartbeat, Applied state, one submit event, task succeeded, clean exit,
  lease expiry offline). Added `npm run test:staging` and a `workflow_dispatch`
  staging-proof CI workflow (NOT yet run, so no CI claim). Full verification:
  npm ci 0 (0 vulns), audit 0, typecheck 0, lint 0 errors/26 warnings, npm test
  43 files 383 passed/8 skipped, test:e2e 30/30, build 0. Free-only (₹0).
  No commit, push, deploy, production access or Task Scheduler registration.
## JP-025 — Event-driven cloud browser worker (2026-11-27)

- Architecture: queued browser-apply tasks now trigger GitHub Actions `workflow_dispatch` via a new server-only `src/lib/worker-dispatch.ts` using `GITHUB_WORKER_DISPATCH_TOKEN`; request body is exactly `{ref:'main'}` with no inputs/PII; bounded 10s timeout, retries only for 429/5xx/network; token never logged or returned. `GITHUB_API_URL` is a test-only override pointing at the local fake endpoint.
- Queue-first flow: browser submission and automatic application no longer require a fresh worker heartbeat; they enqueue then fire-and-forget dispatch. The DB queue remains authoritative; tasks stay queued until claimed. Health treats configured-but-idle cloud worker as healthy and keeps heartbeat diagnostics in additive fields.
- Worker: bounded ONE_SHOT queue drain (DRAIN_IDLE_MS default 35s, MAX_RUNTIME_MS default 480s), graceful SIGTERM/SIGINT, offline heartbeat on clean exit, atomic claim and idempotent result preserved.
- Verification: npm ci 0 (0 vulns), npm audit 0, typecheck 0, lint 0 errors/26 warnings, npm test 47 files 436 passed/8 skipped, npm run test:e2e 30/30 with bounded drain worker and fake dispatch endpoint, build 0. Dispatch tests 22/22 including local URL override. No production access, push, or deploy.


- 2026-11-28 — JP-026 (cloud worker reliability hardening): addressed all JP-025 review blockers locally. DB-backed dispatch outbox with pending/leased/accepted/failed states, atomic task+outbox insertion, bounded awaited GitHub dispatch, retry/backoff and sanitized error categories; workflow concurrency `cancel-in-progress:false` + `queue:max` (100 pending cap); unified 9-state worker model across health/worker APIs and Settings UI; production-fixed GitHub API URL with non-prod loopback-only override; workflow execution API and sanitized run tracking; queue-aware recovery in cron tick. New migration 0006 (`worker_dispatch_outbox`) registered in setup-supabase.js, staging runner and backup verifier; REVOKE guarded for plain local Postgres. Full verification: npm ci 0 (0 vulnerabilities), npm audit 0, typecheck 0, lint 0 errors/26 warnings, npm test 52 files 535 passed/8 skipped, test:e2e 30/30, build 0. E2E proved durable-outbox browser submit, bounded drain worker, explicit confirmation, execution API 200, Applied state, one event, task succeeded, idle shutdown, 401/400/duplicate/AI-fallback. No production access, commit, push, deploy, or migration applied. Decision: READY FOR INDEPENDENT REVIEW (not production-ready; migration 0006/env vars/operator steps still required).

 - 2026-11-28 � JP-027 (CI migration and health reliability fixes): corrected three HIGH/MEDIUM findings from the independent JP-026 review. (1) `.github/workflows/e2e.yml` now provisions fresh disposable Postgres with Supabase-compatible roles/auth.uid fixtures, applies migrations 0001�0006 in order (including guarded REVOKE and company_reviews DDL), and verifies `public.worker_dispatch_outbox` with `to_regclass` before E2E. (2) Health and worker GET now share outbox-aware derivation; unreadable outbox is reported as `outbox_unavailable`, degrades overall health (HTTP 200, not 503), logs sanitized generic errors, and shows a destructive Settings UI badge. (3) GitHub workflow dispatch now posts `{ref:'main', return_run_details:true}` and captures/validates only `workflow_run_id` via digits-only sanitizer; 204 returns null; malformed/missing JSON yields null; no newest-run/timing inference; response body never logged. Full verification on final tree: npm ci 0 (0 vulns), npm audit 0, typecheck 0, lint 0 errors/26 warnings, npm test 52 files 573 passed/8 skipped, npm run test:e2e 30/30, build 0. E2E health log shows status degraded, worker online, workerDispatchConfigured true, workerState idle, workerHeartbeatOnline false (expected on-demand worker). Non-fatal bootstrap duplicate-column and MODULE_TYPELESS warnings persisted. All changes remain uncommitted/unpushed/undeployed; no production access.

- 2026-11-30 � JP-033 (database bootstrap and migration readiness, branch jp-025-027-cloud-worker-reliability / PR #3): fixed SQLite/PG app_meta drift, made company_reviews self-contained in migration 0005, removed hidden E2E DDL fixtures, added fail-closed read-only migration preflight in setup-supabase.js (roles anon/authenticated, auth schema, auth.uid() metadata, company_reviews, automation_tasks), and documented prerequisites in docs/DB_BOOTSTRAP_READINESS.md. Fresh SQLite tests 3/3; migration-readiness 16/16; fresh disposable PG migrations 0001-0006 applied cleanly with local-only Supabase fixtures, RLS on 37 tables, RLS validation 12/12; full suite npm ci/audit/typecheck/lint (0 errors, 26 pre-existing warnings)/npm test 58 files 643 passed 14 skipped/npm run test:e2e 30/30/build all exit 0. No production DB, secrets, deploys, main push or PR merge.
