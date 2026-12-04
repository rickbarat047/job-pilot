# JP-027 — CI Migration Coverage and Health Reliability

## Goal
Fix the two HIGH defects from the JP-026 independent review and add safe GitHub workflow-run correlation, with disposable-environment proof only. No production access, commit, push, deploy, or workflow dispatch.

## Constraints
- Baseline: current uncommitted JP-025/JP-026 working tree.
- No production DB/Supabase, secrets, env vars, migrations, deploy, push, commit, branch, or real workflow dispatch.
- Preserve all existing work; never commit `backups/`.
- TDD, verification before completion, no weakened health/auth/RLS/approval.
- Leave all changes uncommitted/unpushed.

## Decisions
- E2E provisioning applies migrations 0001, 0002, 0003, 0004, 0005, 0006 in order from a genuinely fresh DB.
- Health distinguishes unreadable/missing outbox (`outbox_unavailable`, degraded) from empty readable outbox (`idle`).
- Dispatch uses `return_run_details=true` where supported; `workflow_run_id` captured from validated response only, never inferred.

## Phases
### Phase 1: Inspect current E2E/health/dispatch code — COMPLETE
### Phase 2: Fix fresh E2E migration 0006 provisioning — COMPLETE
### Phase 3: Fix outbox failure health semantics — COMPLETE
### Phase 4: Workflow-run correlation — COMPLETE
### Phase 5: Regression tests — COMPLETE
### Phase 6: Full verification and delivery — COMPLETE

## Next Step
All fixes implemented and verified; deliver final report with independent-review readiness decision.
