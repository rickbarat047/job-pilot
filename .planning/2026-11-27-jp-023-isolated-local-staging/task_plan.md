# JP-023 — Isolated Local Staging Environment

## Goal

Prove that the JP-022 persistent Windows worker can run safely against a completely isolated local staging deployment on the existing Windows PC, with ₹0 additional infrastructure spend. Never connect it to production.

## Constraints

- Baseline: commit `b479683`; do not push or deploy until this environment has been tested and reviewed.
- No production database, Supabase project, secrets, migration 0005, real applications, real employers, real emails or push notifications.
- No Fly.io, Railway, paid Render/VPS/Docker hosting, Docker Desktop, WSL or Vercel changes.
- Do not register or start Task Scheduler on the actual PC; scripts remain dry-run/inert.
- No weakening of auth, RLS, approval-first flow, health checks or lease semantics.
- TDD for new behaviour; verification-before-completion; never print secrets.

## Decisions

- Dedicated local disposable PostgreSQL database; local test migrations only; no Supabase production connection.
- Fixture source adapter + fake employer server already in `scripts/e2e/`; reuse for staging.
- Local staging worker uses `APP_URL=http://127.0.0.1:3000` and a separate, generated staging `WORKER_TOKEN`.
- Keep current health/lease semantics: expired lease = offline; `recentlySeen` and `processing` separate; no timestamp manipulation.
- Windows scripts stay dry-run; provide an explicit manual operator workflow.

## Phases

### Phase 1: Configuration audit — IN_PROGRESS

Inspect DB adapters, Supabase, auth, storage, AI, email, discovery sources, worker APIs and E2E setup. Record minimum local configuration and all external-side-effect seams in findings.md.

### Phase 2: Isolated database and seed

Create dedicated disposable staging DB on local PostgreSQL; apply only necessary local test migrations; seed test users/profiles/jobs/approved applications; provide safe reset procedure.

### Phase 3: Side-effect isolation

Wire fixture source, fake employer, deterministic/mock AI, no email, no push, no real employer requests; add guards preventing fallback to production credentials.

### Phase 4: Persistent worker integration

Configure `scripts/persistent-worker.mjs` for local staging with separate worker token; test startup heartbeat, online status, idle renewal, claim, fake-employer automation, explicit confirmation, idempotent result, shutdown, lease expiration and health transitions.

### Phase 5: Operator workflow and verification

Review Windows scripts for safety; document exact manual start/stop/reset commands; run npm ci, npm audit, typecheck, lint, test, test:e2e, build; demonstrate one fake-employer task through actual local API + DB.

### Phase 6: Documentation and delivery

Update recovery doc with evidence, changed files, residual blockers and exact manual commands. Do not push or deploy without explicit approval.

## Next Step

Audit the actual configuration files and record findings before writing any staging tooling.

## Final evidence (JP-023)

- Local-only config guard (`src/lib/staging-guard.ts`) 6/6 GREEN; rejects non-local APP_URL/DATABASE_URL, Supabase vars, production-like token, missing fixture opt-in.
- `scripts/staging/run-local-staging.mjs` proof: 11/11 checks passed on local disposable Postgres `jobpilot_staging`; fake employer task applied through real local API/DB with explicit confirmation, single event, task succeeded, clean bounded worker exit, lease-expiry offline and health transitions.
- Full verification: npm ci 0 (0 vulnerabilities), npm audit 0, typecheck 0, lint 0 errors/26 warnings, npm test 43 files 312 passed/8 skipped, test:e2e 30/30, build 0.
- No production DB, secrets, migrations, Task Scheduler registration or deployment. No push until user review.