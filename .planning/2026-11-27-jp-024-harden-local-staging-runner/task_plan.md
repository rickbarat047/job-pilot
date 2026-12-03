# JP-024 — Harden Local Staging Runner and Add Repeatable Verification

## Goal
Harden the JP-023 local staging runner before it is used on the operator's Windows PC: portable PostgreSQL discovery, authoritative staging guard, fail-safe DB operations, reliable child-process lifecycle, repeatable staging proof, and corrected docs. Free-only (₹0); no production access, commit, push, deploy, Task Scheduler registration, real applications or emails.

## Constraints
- Baseline commit `aa2b018465ea415aa937126db6d3470cdc5c8be2`.
- NO commit, NO push, NO Vercel deploy, NO production workflow triggers.
- No production DB/credentials/secret values, no Supabase project, no migration 0005.
- No paid infrastructure, no Docker Desktop, no cloud provisioning.
- Do not register/start Windows Task Scheduler on the actual PC.
- TDD: failing test before production code; verification before completion.
- Keep `MAX_TASKS=1`; never weaken health/lease/auth/RLS/approval.
- Never print secrets; `.planning/` stays untracked.

## Decisions
- Resolve PostgreSQL tools from PATH, with optional `PG_BIN`; no personal absolute paths committed.
- `assertStagingConfig()` is the single authoritative guard; child env is allowlisted, not inherited.
- Destructive DB commands only after exact DB name + local host + local URL verification.
- Real persistent-worker orchestration is proven, not just static source checks.
- CI staging proof uses disposable PostgreSQL + fake employer; Windows smoke steps stay manual.

## Phases

### Phase 1: Inspect baseline
**Status:** complete
- Inspect `scripts/staging/run-local-staging.mjs`, `src/lib/staging-guard.ts`, its tests, `docs/LOCAL_STAGING_WORKFLOW.md`, `package.json`, workflow files.

### Phase 2: Portable PostgreSQL and authoritative guard
**Status:** complete
- PG_BIN/PATH discovery, executable validation, clear errors; use `assertStagingConfig()`; expand prohibited credential checks and negative tests; restricted child env.

### Phase 3: Fail-safe database operations
**Status:** complete
- Verify DB name/host/URL before TRUNCATE; distinguish already-exists; repeated-run safety; partial failure handling.

### Phase 4: Process lifecycle and repeatable proof
**Status:** complete
- Await worker exit, confirm result, kill all children on every exit path, always clean temp dir, add `test:staging` command and CI job.

### Phase 5: Documentation and verification
**Status:** complete
- Remove personal paths; document PG discovery, PG_BIN, start/stop, safeguards, commands, expected output, reset, local vs CI; run full verification and staging proof.

### Phase 6: Delivery
**Status:** complete
- Provide changed files, test results, staging proof output, portability risks, exact Windows manual steps; wait for operator approval before any commit/push/deploy.

## Next Step
Inspect the baseline files and write the first failing staging-guard credential tests, then harden the guard and runner.

## Errors Encountered
| Error | Attempt | Resolution |
|-------|---------|------------|
| — | — | None yet |

## Final evidence (JP-024)

- Hardened `src/lib/staging-guard.ts` with authoritative local-only guard plus
  `restrictedStagingEnv()`; targeted suite 77/77 GREEN.
- Rewrote `scripts/staging/run-local-staging.mjs`: portable PG_BIN/PATH discovery,
  exact DB-name/local-host checks before destructive ops, restricted child env,
  wait-for-worker-exit, signal cleanup, no personal paths.
- Hardened staging proof: 15/15 checks passed locally, including config guard,
  PG discovery, exact DB name, localhost host check, seed, fake employer, app
  health degradation with worker offline, online heartbeat, Applied state,
  one submit event, task succeeded, clean exit, lease expiry offline.
- Added `npm run test:staging` and `.github/workflows/staging-proof.yml`
  (workflow_dispatch only; not yet run, so not CI-verified).
- Full verification: npm ci 0 (0 vulns), npm audit 0, typecheck 0, lint 0 errors/26 warnings,
  npm test 43 files 383 passed/8 skipped, test:e2e 30/30, build 0.