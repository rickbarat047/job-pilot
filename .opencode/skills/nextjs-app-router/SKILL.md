---
name: Next.js App Router (JobPilot)
description: Use for Next.js 16 App Router work in JobPilot AI - Route Handlers, server/client boundaries, cookie sessions, caching, and framework deprecations.
---

# Next.js App Router — JobPilot AI

JobPilot runs on **Next.js 16.4.6 App Router with Turbopack** (`src/app`, `src/lib`, alias `@/*`). This version has breaking changes; do not assume older Next.js conventions.

## Before writing framework code
1. Read the relevant guide under `node_modules/next/dist/docs/` (both workspace `AGENTS.md` and `node_modules/next/AGENTS.md` require it). Start with `01-app/01-getting-started/15-route-handlers.md` for Route Handlers.
2. Heed deprecation notices. The build currently warns that the `middleware` convention is deprecated in favor of `proxy`; do not add new `middleware` files.

## Route Handlers
- Files are `src/app/api/<name>/route.ts` and export HTTP verbs (`GET`, `POST`, `DELETE`, ...) as async functions using Web `Request`/`NextResponse`. They are app-dir only and not cached by default.
- Cookie-authenticated mutations must call `assertSameOrigin(request)` and derive the user from `requireApiUser()` / `getSessionUser()` — never from a request body or query parameter.
- Existing idiom (see `src/app/api/auth/register/route.ts`): `assertSameOrigin` → rate limit (`checkRateLimit`, 503 when unavailable) → `request.json()` → `zod` parse → business call → generic error message in the catch, with `AuthError` and `z.ZodError` mapped explicitly.
- Keep error responses generic; log sanitized messages only. Do not return raw exception text.

## Server/client boundary
- Components are server components by default. Add `"use client"` only for interactivity (state, effects, browser APIs).
- Never import server-only modules (`@/lib/db`, `@/lib/auth`, `@/lib/storage`, `@/lib/worker-auth`) into a client component. Fetch through Route Handlers or pass serializable props from a server component.
- Secrets belong only in server modules. Never put a secret in a `NEXT_PUBLIC_*` variable or in client bundles.
- Session cookie (`src/lib/auth.ts`) is HttpOnly, SameSite=Lax, `secure` in production; tokens are random and stored only as SHA-256 hashes.

## Regression tests
- Tests live beside library code as `src/lib/*.test.ts` (security regressions as `*.security.test.ts`), not under `src/app`. Vitest mocks `@/lib/db`, `next/headers`, and storage.
- For route behavior changes, add a focused regression test that asserts status codes and that no irreversible side effect occurred on failure.

## Verification
Run, in order, after any App Router change:
```
npm.cmd run typecheck
npm.cmd test -- <focused test file>
npm.cmd test
npm.cmd run lint
npm.cmd run build
```
Baseline: typecheck exit 0; 708 passed / 14 skipped (722 total); lint 0 errors / 25 pre-existing warnings; build exit 0 with 61 static pages and 5 pre-existing warnings. Do not "fix" those warnings in unrelated work.

## Environment
Use `npm.cmd` (the `.ps1` shim is blocked by execution policy). PowerShell helper scripts require `-ExecutionPolicy Bypass`. Node v26.14.0 is the verified baseline.
