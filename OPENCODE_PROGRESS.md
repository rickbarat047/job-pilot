# OpenCode Progress — JobPilot AI

> Updated at every verified milestone. Another engineer should be able to reconstruct the whole session from this file plus `DEVELOPMENT_HANDOFF.md`.

## Current phase
OPENCODE-004 — Harness-only E2E fix verified. CI run `47370081708` is fully green: both `check` and `e2e` jobs pass against the disposable postgres:16 service. PR #4 remains open and unmerged.

## Current task
Record the green CI evidence in the continuity documents and close out the milestone. No further application changes are required. Do not merge PR #4.

## Completed tasks
1. Read-only reconciliation of both worktrees; full report in `RECONCILIATION_REPORT.md`.
2. Dedicated branch `opencode/jobpilot-continuation-20261203` created with all uncommitted/untracked work preserved.
3. Full technical assessment: stack, routes, auth, dual DB providers, migrations/RLS, workers, CI, environment configuration, tests, deployment.
4. Codex progress reconstructed from code, git history, tests, and existing planning files.
5. Baseline established: typecheck, 720 tests, lint, build — all passing with only pre-existing warnings.
6. Cascade assumption verified in both `src/lib/schema.ts` and `supabase/migrations/0001_schema.sql`, plus `PRAGMA foreign_keys = ON` in `src/lib/db.ts`.
7. Continuity documents created: `DEVELOPMENT_HANDOFF.md`, `OPENCODE_PROGRESS.md`, `ENGINEERING_DECISIONS.md`.
8. **Milestone 1:** fail-closed account deletion implemented and regression-tested (red → green), all verification gates re-run and passing.
9. **Milestone 2:** six project-local OpenCode skills created, discovered, and committed in `dce4bad`; toolkit audit recorded; no application code changed.
10. **Milestone 3 root cause:** E2E runner assumed an external Postgres at `127.0.0.1:55432` with no readiness/identity/migration checks and inherited `.env` credentials that could redirect storage to production Supabase.
11. **Milestone 3 implementation:** fail-closed DB identity + marker checks, migrations applied by the runner, isolated child env, account-deletion happy-path and four failure scenarios, CI postgres service job.
12. **Milestone 3 semantics:** deferred HTTP status cleanup fixed — `AuthError` propagates its status, unexpected errors return 500, fail-closed 503 preserved.

## Work in progress
- Milestones 1 and 2 are committed, pushed, and under review in PR #4 (still open, not merged).
- OPENCODE-003/004: all local gates pass; real-Postgres E2E passed in CI run `47370081708` (both jobs green). Two harness-only fixes were required after push: `8a543e1` (seed blocked storage path without harness EISDIR) and `c54c375` (avoid throttled fifth registration by reusing the `broken` survivor).

## Checkpoint (milestone 1)
- **Branch:** `opencode/jobpilot-continuation-20261203` (tracking `origin/...`)
- **Commit:** `7847922` — `OPENCODE-001 fail-closed account deletion, continuity docs`
- **Push:** succeeded (new remote branch)
- **Pull request:** https://github.com/rickbarat047/job-pilot/pull/4 — targets `jp-025-027-cloud-worker-reliability` as a stacked PR because PR #3 is still open. **Not merged.**
- **Milestone 2 commit:** `dce4bad` — `OPENCODE-002: add project engineering skills and tooling audit` (pushed; PR #4 updated, still not merged).
- **Milestone 3 commit:** pending verification and review; will be appended once pushed.

## Files modified this session
Milestone 1 (already committed):
- `src/app/api/settings/account/route.ts` — fail-closed storage-reference audit; best-effort session cleanup.
- `src/lib/account-cleanup.security.test.ts` — rewritten ownership test (503/fail-closed), plus two new regression tests.
- `.planning/2026-12-03-opencode-jobpilot-takeover/{task_plan.md,findings.md,progress.md}`
- `RECONCILIATION_REPORT.md`, `DEVELOPMENT_HANDOFF.md`, `OPENCODE_PROGRESS.md`, `ENGINEERING_DECISIONS.md` (new)
- Preserved inherited (pre-existing, uncommitted) changes also included in this checkpoint: `src/app/(app)/settings/page.tsx`, `src/app/page.tsx`, `src/app/privacy/page.tsx`, `src/app/sitemap.ts`, `src/lib/account-deletion.security.test.ts`, `src/lib/storage.ts`, `src/app/account-deletion/page.tsx`, `src/app/download/android/page.tsx`, `scripts/android/stage-release.ps1`, and `.planning/` history.

Milestone 2 (OPENCODE-002, toolkit — no application code changed):
- `.opencode/skills/nextjs-app-router/SKILL.md` (new)
- `.opencode/skills/typescript-quality/SKILL.md` (new)
- `.opencode/skills/supabase-postgres/SKILL.md` (new)
- `.opencode/skills/application-security/SKILL.md` (new)
- `.opencode/skills/testing-regression/SKILL.md` (new)
- `.opencode/skills/github-engineering/SKILL.md` (new)
- `AGENTS.md` — skill inventory and usage guidelines appended.
- `DEVELOPMENT_HANDOFF.md`, `ENGINEERING_DECISIONS.md`, `OPENCODE_PROGRESS.md` — continuity updates.
- Local-only planning state (not part of the toolkit commit): `.planning/2026-12-03-2026-12-03-opencode-engineering-toolkit/`.

Milestone 3 (OPENCODE-003, pending this checkpoint):
- `scripts/e2e/run.mjs` — explicit E2E marker, DB identity/marker verification, migrations, isolated child env, account-deletion Stage G.
- `src/app/api/settings/account/route.ts` — `AuthError` status propagation; unexpected errors return 500.
- `src/lib/account-cleanup.security.test.ts`, `src/lib/account-deletion.security.test.ts` — updated with AuthError mock and new status expectations.
- `.github/workflows/ci.yml` — isolated `e2e` job with postgres:16 service.
- Local-only planning state (not committed): `.planning/2026-12-03-opencode-003-postgres-e2e/`.

## Bugs discovered
1. **Orphaned PII on account deletion (high, FIXED).** `ownedStoragePaths()` dropped every candidate that failed ownership validation. With the hard-delete cascade, those files became permanently orphaned with no metadata row left for retry/audit.
2. **False failure after successful deletion (medium, FIXED).** `destroySession()` threw inside the same try block as the irreversible delete, producing HTTP 400 even though the account was gone.
3. **Error status semantics (low, FIXED in milestone 3).** Genuine server errors and auth failures mapped to HTTP 400; now `AuthError` status (401/403) is preserved and unexpected errors return 500. Fail-closed storage errors remain 503.
4. **E2E could target the wrong database (high, FIXED).** The runner connected to `127.0.0.1:55432` and truncated tables without checking database identity, and inherited production-shaped Supabase/SMTP env values that Next.js could load from `.env`.

## Root causes
1. Validation was treated as a filter (drop invalid entries) rather than a precondition (abort on invalid entries), combined with a destructive cascade that removed the only record of the rejected file.
2. Session cleanup was inside the unguarded try block containing the irreversible DB delete.
3. The E2E runner treated a localhost port as sufficient identity proof and relied on ambient environment; neither a database marker nor a sanitized child env was enforced.

## Tests executed
| Command | Result |
|---------|--------|
| Targeted (before fix, red) `npm.cmd test -- src/lib/account-cleanup.security.test.ts` | 2 failed / 3 passed — exactly the two new regressions |
| Targeted (after fix) `npm.cmd test -- src/lib/account-cleanup.security.test.ts src/lib/account-deletion.security.test.ts` | 2 files passed, 10 tests passed |
| `npm.cmd run typecheck` | PASS (exit 0) |
| `npm.cmd test` | 62 files passed / 2 skipped; **708 passed** / 14 skipped (722 total); 1.44s |
| `npm.cmd run lint` | exit 0; 0 errors, 25 pre-existing warnings (unchanged) |
| `npm.cmd run build` | PASS (exit 0); 61 static pages; 5 pre-existing warnings (unchanged) |

Milestone 3 additions:
| Command | Result |
|---------|--------|
| `node --check scripts/e2e/run.mjs` | PASS (exit 0) |
| Targeted `npm.cmd test -- src/lib/account-cleanup.security.test.ts src/lib/account-deletion.security.test.ts` | 2 files passed, 11 tests passed |
| `npm.cmd run typecheck` | PASS (exit 0) |
| `npm.cmd test` | 62 files passed / 2 skipped; **709 passed** / 14 skipped (723 total); 1.43s |
| `npm.cmd run lint` | exit 0; 0 errors, 25 pre-existing warnings (unchanged) |
| `npm.cmd run build` | PASS (exit 0); 61 static pages; 5 pre-existing warnings (unchanged) |
| Real-Postgres E2E | **PASS in CI run `47370081708`** (`e2e` job, disposable postgres:16 service, 1m49s); not runnable locally (`ECONNREFUSED 127.0.0.1:55432`, no local Docker/Postgres/WSL) |

Baseline was 706 passed / 720 total; after milestones 1–3: 709 passed / 723 total. No regressions. CI run `47370081708`: `check` PASS (1m12s: typecheck, lint, npm test, build), `e2e` PASS (1m49s: npm ci, Playwright chromium install, npm run test:e2e). Only pre-existing annotations (Node 20 action deprecation, two no-img-element warnings, one react-hooks warning). Previous failures resolved: 47167094956/47167657110 (Docker bridge identity gate), 47168593860 (harness EISDIR seeding), 47368987497 (register rate-limit collision).

## Build results
PASS. `/account-deletion` and `/download/android` are prerendered. Warnings are pre-existing (pdfjs-dist ESM externalization, dynamic filesystem access tracing in `db.ts`/`storage.ts`, deprecated `middleware` convention).

## Verification evidence
- Git: both directories at identical base commit `0ed30098c82caa6d02352841afb10c6d50e7a489`; branch created without disturbing 8 modified + 5 untracked items; staging area empty before review.
- Schema: `REFERENCES users(id) ON DELETE CASCADE` in both local and production schemas (lowercase in Postgres migration); `PRAGMA foreign_keys = ON`.
- Tests: red/green transition captured for the two new regressions; full suite green.
- Secret scan: no private keys, live tokens, or real credentials in files staged for this milestone; all URL-pattern matches are pre-existing placeholder test fixtures. `.env`, `storage/`, `data/`, backups, and worker-local config remain gitignored.

## E2E safety design (OPENCODE-003)
- `E2E_SAFETY_MARKER=jobpilot-e2e-disposable` must be set in the **parent** process before any destructive cleanup; `E2E_DB_NAME` must match `jobpilot_e2e[_suffix]`.
- Before `TRUNCATE`, the runner verifies `current_database()` and `current_user`, then creates and confirms an `e2e_safety_marker` row in the target database. Client/server addresses are logged for diagnostics but are **not** a gate: Docker-published CI ports present bridge addresses (`client=172.18.0.1`, `server=172.18.0.2`), so a loopback requirement rejected a genuine disposable database (CI run 47167094956).
- Migrations `0001_schema.sql`, `0003_push_subscriptions.sql`, `0006_worker_dispatch_outbox.sql` are applied by the runner before destructive operations (`ensureSchema()` is a no-op on Postgres).
- Child processes receive only the existing `restrictedStagingEnv` allowlist plus explicit empty Supabase/SMTP/Redis/Sentry/VAPID/CRON keys, so Next.js cannot re-inject production values from `.env`.
- Account-deletion Stage G covers: happy path (cascade rows + storage files + session invalidation + cross-user isolation), unsafe reference → 503, storage failure → 503, DB lookup failure injection → 500, and documents that session-clear failure remains unit-covered.

## Remaining blockers
- No local Docker/Podman/Postgres/psql/WSL distro is installed; real-Postgres E2E cannot be executed in this workspace without user authorization to install tooling. CI has now provided the genuine E2E run (green).
- No production deployment or production data work is authorized.

## Next recommended task
Open-code review of PR #4 by the human reviewer; then merge or request changes. No further engineering task is required from this takeover unless the review raises one. Keep PR #4 open and unmerged until then.

## Tooling audit (OPENCODE-002)
| Tool | Availability | Notes |
|------|--------------|-------|
| TypeScript | Available — 5.9.3 | `npm.cmd run typecheck`; strict, noEmit, `@/*` alias. |
| ESLint | Available — 9.39.5 + eslint-config-next 16.4.6 | `npm.cmd run lint` → `eslint src`; 0 errors / 25 pre-existing warnings. |
| Vitest | Available — 5.0.5 | `npm.cmd test`; node env, `src/**/*.test.ts`. |
| Playwright | Available — package 1.65.1 (declared ^1.55.1) | Used as a library by `scripts/browser-worker.mjs` and `scripts/persistent-worker.mjs`; browsers present in `%LOCALAPPDATA%\ms-playwright`. No `playwright.config.*` and no `@playwright/test` runner. |
| Supabase CLI | Not installed | Not on PATH; no installation performed. |
| PostgreSQL client (`psql`) | Not installed | Not on PATH. |
| pgTAP / `pg_prove` | Not installed | Not on PATH; RLS checks rely on Vitest static assertions and an opt-in loopback probe. |
| OpenCode | v2.3.2 | Project skills discovered automatically from `.opencode/skills/`; no `opencode.json(c)` in the project, no skills array/permissions overrides globally. |

No packages were installed, upgraded, or added. No production configuration was modified.

## Skill validation
- All six `SKILL.md` files have valid frontmatter: line 1 `---`, a `name:` line and a `description:` line (12 matching lines across 6 files), closing delimiter, and project-specific bodies.
- OpenCode v2.3.2 advertised all six new skills automatically after file creation (system skill inventory update), confirming discovery without a restart.
- Loading `@testing-regression` through the `skill` tool returned the full body with base directory `G:\job ai\.opencode\skills\testing-regression`, confirming registration and body injection.
- No application source file was modified in this milestone.

## Planning artifact hygiene
- PR #4 diff vs `jp-025-027-cloud-worker-reliability`: 159 files, 4499 insertions, 53 deletions; 144 of those files are under `.planning/`.
- Durable: 21 × `task_plan.md`, 21 × `findings.md`, 21 × `progress.md` — historical engineering records; keep versioned.
- Ephemeral: 20 × `.attestation`, 20 × `.mode`, 20 × `.nonce`, 20 × `.stop_blocks`, 1 × `.active_plan` — planning-tool state; should remain local via `.gitignore` going forward.
- Nothing was deleted or removed. New planning state from this milestone is intentionally uncommitted/local, and the tracked `.planning/.active_plan` pointer was restored to its prior value so the toolkit commit excludes it.

## JP-039C release progress (2026-12-05)

- Owner-authorized release milestone: permanent keystore + RSA 2048/SHA256withRSA alias `jobpilot-release`, 10000-day validity, outside repo; passwords via hidden prompts only.
- Signed APK verified and artifact checks passed; device release-AST installed and launched on disposable emulator; website loader now supports allowlisted external release URL with local-checksum fallback; scripts hardened; tests/typecheck/lint/build green; publish dry-run green.
- Curated commit `957943b` pushed; PR #8 open (base `opencode/jobpilot-continuation-20261203`); owner keystore backup confirmation received.
- GitHub Release `android-v1` published (tag target `11c1458`, asset 1,130,486 bytes, SHA-256 re-download verified); Asset Links not deployed; website not deployed to Production; no production change.

## JP-039D final checkpoint (2026-12-05)

- Commits on `opencode/jobpilot-android-twa-20261204`: `957943b` (initial Android release + website integration), `0bd185b` (release tag targets source commit; generated whitespace cleanup), `11c1458` (PowerShell native stderr handling during release checks), `ca7fb8f` (published-state documentation).
- Latest CI run `47545488967` on `ca7fb8f`: `check` PASS and `e2e` PASS.
- GitHub Release `android-v1` published; APK checksum independently verified by re-download.
- PR #8 still open and unmerged. Production deployment and TWA verification still pending.
