# JobPilot AI — Development Handoff

## Permanent Release Workflow (Vercel Production)

- Production URL: `https://jobpilot-ai-sand.vercel.app/`
- Vercel project: `jobpilot-ai` (`prj_nhErrUS93xjGhlodcerBgbe3COlU`), team `rick-e181`
- Git repository: `rickbarat047/job-pilot` (GitHub)
- Canonical Vercel Production Branch: `main`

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

- Script: `scripts/deployment/verify-deployment.ps1`
- Usage: `powershell -ExecutionPolicy Bypass -File scripts/deployment/verify-deployment.ps1`
- Options: `-FailOnWorkerOffline`

### Current deployment checkpoint (verified 2026-12-05)

- Production Branch: `main` (confirmed via `vercel project inspect`).
- Latest Production deployment: `dpl_9W5fwayQ2d64DpwLhPvffa4yAr4N` — state `READY`, target `production`, source branch `main`, commit SHA `aac628812b58d91028b6d6c3cde7ba882edeb169`.
- Latest GitHub `main` SHA: `aac628812b58d91028b6d6c3cde7ba882edeb169` — Production SHA / GitHub `main` SHA match: PASS.
- Production domain: `https://jobpilot-ai-sand.vercel.app/` — HTTP 200; `/api/health` HTTP 200, status `degraded`, worker `offline`, other components ok (frontend/database/authentication/storage ok, ai/email configured).

### Known production blockers (PR #3 — OPEN, head `jp-025-027-cloud-worker-reliability`, base `main`)

- Migration `0006_worker_dispatch_outbox.sql` is documented as unapplied to Production.
- `GITHUB_WORKER_DISPATCH_TOKEN` is absent from the Vercel Production environment.
- The real GitHub dispatch API has not been tested.
- `GITHUB_API_URL` must not be configured in Production.

Do not apply migrations, modify secrets, or merge PR #3 without explicit authorization.

---

## Handoff notes

- Permanent main-based continuous deployment is the operating standard for this project.
- Every completed, tested change that reaches `main` automatically updates the production deployment at `https://jobpilot-ai-sand.vercel.app/`.
- The release workflow and verification tooling live in this repository (`AGENTS.md`, `scripts/deployment/verify-deployment.ps1`, GitHub engineering workflow).
