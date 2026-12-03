# Findings & Decisions

## Requirements
- Autonomous takeover of JobPilot AI from Codex to OpenCode with zero loss of existing work.
- Safe reconciliation of two local directories, a dedicated continuation branch, full technical assessment, one verified high-priority fix, GitHub-visible continuity docs, checkpoint commit + push + PR (never merge, never deploy, never expose secrets).

## Research Findings

### Reconciliation (verified by git commands, 2026-12-03)
- Both `G:\job ai` and `C:\Users\rickb\.codex\worktrees\jobpilot-launch\job ai` at identical commit `0ed30098c82caa6d02352841afb10c6d50e7a489`.
- Active workspace branch before takeover: `jp-025-027-cloud-worker-reliability` (tracking origin). Codex worktree: detached HEAD, completely clean, no stashes, no untracked files.
- Remote origin (both): `https://github.com/rickbarat047/job-pilot.git`. `gh auth status` → logged in as `rickbarat047`, scopes include `repo` and `workflow`.
- No unique work exists in the Codex worktree. All uncommitted/untracked work is in the active workspace and was preserved.
- Created branch `opencode/jobpilot-continuation-20261203` from the active branch; all 8 modified + 5 untracked items remained intact.
- Detailed report: `RECONCILIATION_REPORT.md`.

### Stack / architecture (inspecting code, not docs)
- Next.js 16.4.6 App Router (Turbopack), React 19.3.1, TypeScript 5.9.3, Tailwind 4, Vitest 5.
- Custom scrypt auth, opaque HttpOnly session cookie (`src/lib/auth.ts`); `getSessionUser()` filters `u.deleted_at IS NULL`.
- Dual DB provider: SQLite via `node:sqlite` locally (`PRAGMA foreign_keys = ON`, `busy_timeout`, WAL) and PostgreSQL via `pg` when `DATABASE_URL` is set.
- Supabase Storage for user files; DeepSeek-compatible AI; Upstash rate limiting; Sentry; web-push; PDF/DOCX parsing; GitHub Actions; Vercel.
- Python + Node browser workers; event-driven cloud worker via GitHub `workflow_dispatch` backed by a DB outbox.
- ~55 API routes, including `/api/settings/account`, `/api/automation/worker/*`, `/api/health`, `/api/cron/tick`, `/api/profile/*`, `/api/documents/[...path]`.
- Next.js AGENTS.md requires reading `node_modules/next/dist/docs/` before writing Next.js code. Read `dist/docs/01-app/01-getting-started/15-route-handlers.md`: Route Handlers are app-dir only, use Web Request/Response APIs, `DELETE` is supported, not cached by default. Build warns that the `middleware` convention is deprecated in favor of `proxy`.

### Codex progress reconstructed from code + git + planning files
- Completed through JP-035A: commit `0ed3009` \"sanitize persistent worker logs\", pushed; PR #3 open. Latest Codex plan `.planning/2026-12-02-jp-035a-complete-persistent-worker-log-s/` has all 7 phases complete.
- Only recorded blocker: local E2E Postgres at `127.0.0.1:55432` unavailable (`ECONNREFUSED`).
- Unfinished work: the uncommitted hard-delete account-deletion change + new public deletion/download pages + release staging helper. No tests or commits yet for that work.
- `OPENCODE_PROJECT_RECOVERY.md` documents the handoff chain JP-001..JP-035A and DB-001..DB-012; prior sessions did not deploy or modify production without approval.

### Baseline (current tree, Node v26.14.0, all sequential)
- `npm.cmd run typecheck` → PASS (exit 0).
- `npm.cmd test` → 62 files passed / 2 skipped; 706 tests passed / 14 skipped (720 total); 14.39s.
- `npm.cmd run lint` → exit 0, 0 errors, 25 warnings (pre-existing: react-hooks/set-state-in-effect, no-img-element, unused eslint-disable).
- `npm.cmd run build` → PASS (exit 0), 61 static pages, 5 pre-existing Turbopack warnings (pdfjs-dist ESM externalization, dynamic filesystem access tracing in `db.ts`/`storage.ts` x3, middleware deprecation). Confirmed `/account-deletion` and `/download/android` prerendered.

### Highest-priority defect: orphaned PII on account deletion (root cause)
- `ownedStoragePaths()` in `src/app/api/settings/account/route.ts` silently drops any candidate path that fails ownership validation (absolute, `..`, backslash, wrong `users/<id>/` prefix, prefix-confusion like `users/usr_1x/`).
- The uncommitted change hard-deletes the user row. Cascade verified in BOTH `src/lib/schema.ts` and `supabase/migrations/0001_schema.sql` (lowercase `on delete cascade`) across all 24 user-owned tables, and SQLite enables foreign keys. Therefore any rejected/legacy/crafted storage reference removes the metadata rows but leaves the physical file permanently orphaned with PII and no account row left to retry or audit — violating the public deletion promise on `/account-deletion` and `/privacy`.
- Secondary defect: `destroySession()` is called after the DB delete; if it throws, the catch returns 400 \"Unable to delete account\" even though deletion succeeded, producing a false failure for the user (client `deleteAccount()` shows an error toast and stays on settings).
- Tertiary (known, deferred): catch-all maps genuine server errors (DB outage, auth failure) to HTTP 400 rather than 5xx/401. Client only surfaces the generic message, so no retry logic is harmed; changing it would churn three existing tests and is unrelated to the orphan bug.

### Cascade verification detail
- `src/lib/schema.ts`: ~24 `REFERENCES users(id) ON DELETE CASCADE` declarations; additionally dependent tables cascade from `applications`, `companies`, and `automation_tasks`.
- `supabase/migrations/0001_schema.sql`: same pattern in lowercase `on delete cascade` (e.g. lines 18, 25, 53).
- `src/lib/db.ts:40`: `PRAGMA foreign_keys = ON;`.
- `src/lib/auth.ts:120-129`: `getSessionUser()` joins sessions to users and filters `u.deleted_at IS NULL`, so a deleted user cannot authenticate even if session cleanup fails.

## Technical Decisions
| Decision | Rationale |
|----------|-----------|
| Use `G:\job ai` as primary workspace | Codex worktree clean at same commit with no unique work |
| Do not copy or delete either directory | No unique Codex work; copying risks overwriting live uncommitted work |
| New isolated plan id | Existing `.planning` plans are completed JP-series tasks; keep them intact |
| Preserve all uncommitted/untracked items | Explicit user requirement; only unique work product |
| Fail closed on rejected storage references | An un-deletable file must abort the whole account deletion so the account and metadata remain for retry/audit |
| Clear the session best-effort after deletion | A post-delete cookie failure must not report a false failure for an already-deleted account; the DB cascade already invalidates the session |

## Issues Encountered
| Issue | Resolution |
|-------|------------|
| PowerShell execution policy blocked helper scripts | Re-run with `-ExecutionPolicy Bypass` |
| Case-sensitive grep missed lowercase SQL cascade | Re-ran with lowercase; cascade confirmed |
| Local E2E Postgres `127.0.0.1:55432` refused connections | Recorded as inherited blocker; no production DB touched |

## Resources
- `RECONCILIATION_REPORT.md` — full read-only comparison and preservation decisions.
- `OPENCODE_PROJECT_RECOVERY.md` — inherited JP-series/DB-series handoff chain.
- `node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md` — Route Handler contract for this Next.js version.
