---
name: Testing & Regression Prevention (JobPilot)
description: Use when writing or running tests in JobPilot AI - Vitest conventions, TDD red/green, opt-in disposable-Postgres E2E, Playwright browser worker, and full verification gates.
---

# Testing & Regression Prevention — JobPilot AI

## Vitest baseline
`vitest.config.ts`: `environment: node`, `include: ["src/**/*.test.ts"]`, alias `@` → `src`, `testTimeout: 20000`. Run with `npm.cmd test` (`vitest run`).

Verified baseline at the OPENCODE-001 checkpoint:
- `npm.cmd test`: 62 files passed / 2 skipped; **708 passed / 14 skipped (722 total)**.
- `npm.cmd run typecheck`: exit 0.
- `npm.cmd run lint`: 0 errors / 25 pre-existing warnings.
- `npm.cmd run build`: exit 0, 61 static pages, 5 pre-existing warnings.

## Test layout and style
- Colocate tests with library code as `src/lib/*.test.ts`; security regressions as `src/lib/*.security.test.ts`. There is no Playwright test-runner suite.
- Mock external boundaries with Vitest (`vi.mock` of `@/lib/db`, `next/headers`, `@/lib/storage`). Tests must not contact real networks or production data.
- For every bug fix: write the failing regression test first, confirm it fails for the intended reason (red), implement the fix, confirm green, then run the full suite, typecheck, lint and build.

## E2E and browser worker
- `npm.cmd run test:e2e` → `scripts/e2e/run.mjs`: a custom Node orchestrator that starts a stub server, Next dev on port 3100 and a **disposable** Postgres at `127.0.0.1:55432`, then drives discovery → tailor → approve → browser submit. It never contacts production, real AI providers or email services.
- The local E2E database has been unavailable (`ECONNREFUSED`) since the Codex handoff; record the blocker rather than claiming E2E passed.
- Playwright is installed (`playwright` package, browsers under `%LOCALAPPDATA%\ms-playwright`) and used as a library in `scripts/browser-worker.mjs` and `scripts/persistent-worker.mjs`. There is no `playwright.config.*` and no `@playwright/test` dependency — do not add one unless a concrete gap justifies it.
- `src/lib/rls-validation.test.ts` static checks always run; its live DB probe is opt-in via loopback-only `RLS_TEST_DATABASE_URL` and always rolls back.

## Regression rules
- Never weaken an existing assertion to make a test pass. If behavior legitimately changes, update the expectation deliberately and document why.
- Keep tests generic: assert on status codes, side-effect counts and absence of leaked secrets — not on incidental log formatting.
- Do not install packages or upgrade dependencies to fix a test gap without an identified justification; prefer existing Vitest patterns.
- Report exact commands and results; a written test is not evidence, an executed run is.
