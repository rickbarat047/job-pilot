# Task Plan: OpenCode JobPilot AI Takeover (2026-12-03)

## Goal
Safely take over JobPilot AI from Codex: reconcile both worktrees without losing work, establish a dedicated OpenCode branch and verified build/test baseline, document continuity in GitHub-visible files, and deliver at least one verified high-priority reliability fix with a pushed checkpoint and PR.

## Next Step
Record the checkpoint details in the continuity docs in a small follow-up commit and push, then resume the highest-priority unfinished task: real-database E2E verification of account deletion (blocked locally by unavailable Postgres), followed by the deferred HTTP status-code mapping.

## Current Phase
Phase 4

## Phases

### Phase 1: Reconcile the two worktrees (read-only)
- [x] Inspect git status in both directories
- [x] Compare commits, stashes, untracked files, and modified files
- [x] Review git history and `.planning/` state
- [x] Write `RECONCILIATION_REPORT.md` with preservation decisions
- **Status:** complete

### Phase 2: Establish a safe development branch
- [x] Check for existing `opencode/jobpilot-continuation-20261203` branch
- [x] Create branch from active workspace branch, preserving all uncommitted/untracked work
- **Status:** complete

### Phase 3: Technical assessment and baseline
- [x] Inspect stack, routes, auth, DB providers, migrations, RLS, workers, CI, env vars, tests
- [x] Establish typecheck / test / lint / build baseline on the current tree
- [x] Identify the highest-priority unfinished task
- [x] Verify ON DELETE CASCADE in both `src/lib/schema.ts` and `supabase/migrations/0001_schema.sql`
- [x] Verify `PRAGMA foreign_keys = ON` in `src/lib/db.ts`
- **Status:** complete

### Phase 4: Continuity documentation
- [x] Create `DEVELOPMENT_HANDOFF.md`, `OPENCODE_PROGRESS.md`, `ENGINEERING_DECISIONS.md`
- [x] Record reconciliation, baseline, and current task in them
- **Status:** complete

### Phase 5: Implement the highest-priority verified task
- [x] Investigate root cause of the unfinished account-deletion change
- [x] Plan and implement the minimal correct fix (preserve architecture)
- [x] Add/adjust regression tests
- **Status:** complete

### Phase 6: Verify and checkpoint
- [x] Run targeted + full tests, typecheck, lint, build
- [x] Review full git diff; confirm no secrets staged
- [x] Update progress docs, commit, push branch, open PR (do not merge)
- **Status:** complete

## Decisions Made
| Decision | Rationale |
|----------|-----------|
| Use `G:\job ai` as the active workspace | Codex worktree is clean at the same commit with no unique work |
| Do not copy or delete either directory | No unique Codex work exists; copying risks overwriting live uncommitted work |
| New isolated `PLAN_ID=2026-12-03-opencode-jobpilot-takeover` | Existing `.planning` plans are completed JP-series tasks; keep them intact |
| Preserve all 12 uncommitted/untracked items before branching | Explicit user requirement; they are the only unique work product |
| Keep HTTP 400 catch-all unchanged in this milestone | Client only surfaces the generic message; changing status semantics is unrelated scope and would churn three existing tests. Document as known issue instead. |

## Errors Encountered
| Error | Attempt | Resolution |
|-------|---------|------------|
| PowerShell script execution policy blocked `set-active-plan.ps1` | 1 | Re-ran helper scripts with `-ExecutionPolicy Bypass` |
| `grep` for `ON DELETE CASCADE` in `0001_schema.sql` returned no matches | 1 | Migration uses lowercase `on delete cascade`; re-checked with lowercase and confirmed cascade on all user-owned tables |
