<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:jobpilot-permanent-release-workflow -->

## Permanent Release Workflow — Vercel Production

Canonical production deployment: `https://jobpilot-ai-sand.vercel.app/`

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

<!-- END:jobpilot-permanent-release-workflow -->
