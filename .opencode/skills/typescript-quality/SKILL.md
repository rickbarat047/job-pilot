---
name: TypeScript Quality (JobPilot)
description: Use for strict TypeScript changes in JobPilot AI - shared domain types, database row narrowing, safe JSON columns, and avoiding unsafe any escapes.
---

# TypeScript Quality — JobPilot AI

`tsconfig.json` uses `strict: true`, `noEmit`, `moduleResolution: bundler`, and path alias `@/*` → `src/*`. It includes `**/*.ts`/`**/*.tsx` and excludes `worker` and `scripts`.

## Core rules
- Keep domain types in `src/lib/types.ts` (`PermissionMode`, `ApplicationState`, etc.) and shared infrastructure types next to their module (`DbProvider`, `DbClient`, `SessionUser`, `UserPermissions`, `StorageKeyValidation`).
- Define a row interface for every `get<T>()` / `all<T>()` call in `src/lib/db.ts`. Never let the helper's default `any` leak across a boundary.
- Do not use `as any` to silence the compiler. Where a third-party API genuinely requires it, isolate the cast at a single boundary with a short comment explaining why.
- Validate unknown external input with `zod` in Route Handlers and narrow the parsed result before passing it to application code.

## Database-typed helpers (use these, do not reinvent)
- `get<T>()`, `all<T>()`, `run()`, `count()` in `src/lib/db.ts` accept `?` placeholders; params are normalized (`undefined` → `null`) for both SQLite and Postgres.
- `parseJson<T>(value, fallback)` and `toJson(value)` for JSON/JSONB columns; `toBoolInt()` / `fromBoolInt()` for SQLite integer booleans; `affectedRows(result)` for cross-provider row counts.
- `newId(prefix)` produces prefixed IDs (`usr_`, `ses_`, `sch_`, `aud_`, ...). Preserve the existing prefix convention when adding entities.

## Checking work
```
npm.cmd run typecheck
npm.cmd run lint
```
- ESLint is flat config (`eslint.config.mjs`) with `eslint-config-next/core-web-vitals`. Baseline: 0 errors, 25 pre-existing warnings. Do not introduce new warnings in touched files.
- `npm.cmd test` must stay green (708 passed / 14 skipped at the OPENCODE-001 checkpoint).
- Verify with the real compiler output before claiming a typing change is complete — never infer success from a claim.
