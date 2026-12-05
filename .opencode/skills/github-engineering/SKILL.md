# GitHub Engineering Workflow — JobPilot AI

## Branch and worktree safety

- Active workspace: `G:\job ai`. OpenCode continuation branch: `opencode/jobpilot-continuation-20261203` (tracks origin).
- The Codex worktree at `C:\Users\rickb\.codex\worktrees\jobpilot-launch\job ai` is clean and detached at the same base commit. **Do not prune it.**
- Never use `git reset --hard`, `git clean -fd`, force push, history rewriting, or indiscriminate staging. Preserve all uncommitted and untracked work in both directories.
- Stage explicit paths (`git add <path1> <path2>`), never `git add -A`. Scan the staged diff for secrets and local configuration before committing.

## Permanent release workflow (Vercel Production)

- Canonical production deployment: `https://jobpilot-ai-sand.vercel.app/`
- Vercel project: `jobpilot-ai` (`prj_nhErrUS93xjGhlodcerBgbe3COlU`), team `rick-e181`, repository `rickbarat047/job-pilot` (GitHub).
- Canonical Vercel Production Branch: `main`.

### Permanent release procedure

1. Inspect Git state before every task.
2. Implement requested changes.
3. Run relevant tests, typecheck, lint and build.
4. Review the complete diff and staged files.
5. Commit only verified intended files.
6. Integrate completed changes into `main` through the permitted release process.
7. Wait for Vercel Production deployment.
8. Verify that it is READY and targets Production.
9. Compare its commit SHA with the new `main` SHA.
10. Verify the production domain and a representative route.
11. Report actual deployment evidence.

### Release safety rules

- A Preview deployment, local build, or green CI result is not proof of a Production release.
- Do not bypass branch protection. Do not merge PRs without explicit authorization.
- Retain review gates for database migrations, account deletion, authentication and worker infrastructure.
- Never deploy to production or modify production infrastructure without explicit authorization.

### Deployment verification

- `scripts/deployment/verify-deployment.ps1` verifies the Production Branch, the latest Production deployment, the Production SHA versus the latest GitHub `main` SHA, the production domain HTTP response and the `/api/health` component status. Run with `powershell -ExecutionPolicy Bypass -File scripts/deployment/verify-deployment.ps1`. Worker-offline is reported as a WARNING by default and as a failure with `-FailOnWorkerOffline`.

## Checkpoint procedure

1. Update `OPENCODE_PROGRESS.md` and `DEVELOPMENT_HANDOFF.md` with the verified result.
2. Review the complete Git diff and confirm scope (no secrets, no unrelated local files).
3. Run the relevant tests, typecheck, lint and build; record exact results.
4. Commit with a meaningful milestone message, then push the dedicated branch to origin.
5. Open or update a pull request with `gh` (authenticated as `rickbarat047`). PR #4 is a stacked PR targeting `jp-025-027-cloud-worker-reliability` because PR #3 is still open. **Do not merge any pull request without explicit authorization.**
6. Report using the fields: MILESTONE / IMPLEMENTATION / FILES / TESTING / BUILD / GIT / GITHUB / RISKS / NEXT TASK. Never report a feature as complete merely because code was written.

## Session continuity

At the start of every session, read `AGENTS.md`, `DEVELOPMENT_HANDOFF.md`, `OPENCODE_PROGRESS.md`, run `git status --short --branch`, and resolve the active plan (`.planning/.active_plan` → `task_plan.md`, `findings.md`, `progress.md`). Resume the highest-priority unfinished task. Do not ask the user to re-explain the project.

## Planning artifact hygiene

PR #4 currently carries 144 tracked `.planning/` files:

- Durable historical engineering records: 21 × `task_plan.md`, 21 × `findings.md`, 21 × `progress.md`.
- Ephemeral planning-tool state: 20 × `.attestation`, 20 × `.mode`, 20 × `.nonce`, 20 × `.stop_blocks`, 1 × `.active_plan`.

Recommendation: version the durable Markdown records; keep hook/tool state local via `.gitignore` going forward. Do not delete or remove existing planning files without explicit approval. New planning state created during a toolkit milestone should stay uncommitted/local rather than expanding the PR.
- Note: `.planning/.active_plan` is tracked; restore it to its prior value before a toolkit commit so pointer churn is not published.

## Environment

Use `npm.cmd` (PowerShell `.ps1` shim blocked) and `-ExecutionPolicy Bypass` for PowerShell helper scripts. Never print or commit environment variable values, tokens, private keys or credentials. Never deploy to production or modify production infrastructure without explicit authorization.
