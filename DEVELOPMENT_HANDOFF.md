# Development Handoff — JobPilot AI

> Mandatory continuity document. Read this and `OPENCODE_PROGRESS.md` at the start of every session, then check `git status` and the active branch.

## How to resume (checklist)
1. Read `AGENTS.md` (workspace and, for Next.js work, `node_modules/next/dist/docs/` before writing code).
2. Read this file and `OPENCODE_PROGRESS.md`.
3. Run `git status --short --branch` and confirm the active branch.
4. Read the active plan: `.planning/.active_plan` → `task_plan.md`, `findings.md`, `progress.md`.
5. Resume the highest-priority unfinished task listed in `OPENCODE_PROGRESS.md`.

## Available project skills
OpenCode v2.3.2 discovers six project-local skills from `.opencode/skills/<id>/SKILL.md`: `nextjs-app-router`, `typescript-quality`, `supabase-postgres`, `application-security`, `testing-regression`, `github-engineering`. Invoke them by ID with the `skill` tool when the task matches; see `AGENTS.md` for the inventory and usage guidelines.

## Repository
- Remote: `https://github.com/rickbarat047/job-pilot.git`
- Active workspace: `G:\job ai`
- OpenCode continuation branch: `opencode/jobpilot-continuation-20261203`
- Latest checkpoint: commit `7847922`, pushed; PR #4 https://github.com/rickbarat047/job-pilot/pull/4 (open, stacked on the still-open PR #3, do not merge)
- Prior Codex worktree: `C:\Users\rickb\.codex\worktrees\jobpilot-launch\job ai` (detached HEAD, clean, **do not prune**)

## What was inherited
Both directories were at commit `0ed30098c82caa6d02352841afb10c6d50e7a489`. The Codex worktree had **no unique work** (clean, detached, no stashes). All uncommitted and untracked work lives in the active workspace and was preserved verbatim. See `RECONCILIATION_REPORT.md` for the full comparison.

Latest completed Codex milestone: **JP-035A** — sanitize persistent worker logs (commit `0ed3009`, pushed, PR #3 open). Its plan has all phases complete. Inherited blocker: local E2E Postgres at `127.0.0.1:55432` was unavailable (`ECONNREFUSED`).

Earlier handoff chain (JP-001..JP-035A, DB-001..DB-012) is documented in `OPENCODE_PROJECT_RECOVERY.md`.

## Unfinished work at takeover (preserved, not yet committed)
- Hard-delete account deletion in `src/app/api/settings/account/route.ts` (replaces soft delete) plus resilient `deleteFile()` in `src/lib/storage.ts`.
- Updated security tests: `src/lib/account-cleanup.security.test.ts`, `src/lib/account-deletion.security.test.ts`.
- New public pages: `src/app/account-deletion/page.tsx`, `src/app/download/android/page.tsx`.
- UI/link updates: `src/app/(app)/settings/page.tsx`, `src/app/page.tsx`, `src/app/privacy/page.tsx`, `src/app/sitemap.ts`.
- Helper: `scripts/android/stage-release.ps1`.
- Planning state: `.planning/` (old JP plans untouched; new takeover plan active).

## Current priority
Milestones 1–4 are complete. Account deletion fails closed on unsafe storage references (HTTP 503), treats session cleanup as best-effort, and propagates `AuthError` status (401/403) with unexpected errors mapped to 500. The E2E runner verifies a disposable-database marker and identity, applies migrations, sanitizes child env, and exercises deletion happy/failure paths; CI adds a real postgres:16 E2E job. CI run `47370081708` is fully green (`check` 1m12s, `e2e` 1m49s), confirming real-database E2E with no production access. Next step: human review of PR #4; do not merge until review. See `OPENCODE_PROGRESS.md` for exact results and commit/PR details.

## Safety rules (do not violate)
- Never use `git reset --hard`, `git clean -fd`, force push, or history rewriting.
- Never discard or overwrite uncommitted work in either directory.
- Never print or commit credentials, tokens, private keys, or environment variable values.
- Never deploy to production or modify production infrastructure/data without explicit authorization.
- Do not merge the OpenCode pull request.

## Environment notes
- Use `npm.cmd` (the `.ps1` shim is blocked by execution policy).
- PowerShell helper scripts require `-ExecutionPolicy Bypass`.
- Baseline Node version: v26.14.0.
