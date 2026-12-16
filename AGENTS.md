<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project engineering skills (OpenCode)

Six project-local skills are registered in `.opencode/skills/<id>/SKILL.md` and are advertised automatically by OpenCode v2.3.2. Load them with the `skill` tool by ID when the task matches:

| Skill ID | Use for |
|---|---|
| `nextjs-app-router` | Route Handlers, server/client boundaries, cookie sessions, Next 16 App Router conventions and deprecations. |
| `typescript-quality` | Strict typing, shared domain types, database row narrowing, safe JSON columns. |
| `supabase-postgres` | Dual SQLite/Postgres provider, migrations, RLS, Supabase Storage, transactions, TLS. |
| `application-security` | Auth/authz, worker tokens, rate limits, path ownership, deletion safety, secrets. |
| `testing-regression` | Vitest conventions, TDD red/green, E2E and Playwright worker, verification gates. |
| `github-engineering` | Safe branching, explicit staging, checkpoint commits, PR discipline, continuity docs. |

Usage guidelines:
- Invoke the matching skill before editing code in that domain; skills encode JobPilot's actual conventions, not generic advice.
- For Next.js framework work, still read the relevant `node_modules/next/dist/docs/` guide first (the Next.js block above takes precedence).
- Skills are instructions only; they do not change application behavior. Keep them updated when project conventions change.
- Project skill IDs override global skills with the same ID; avoid creating duplicate IDs.

## Android TWA download and release

- The Android app is a Trusted Web Activity for `https://jobpilot-ai-sand.vercel.app/`; the website remains authoritative for auth/data/navigation. Do not duplicate native auth or user data.
- `/download/android` and the "Download for Android" nav/footer entry are the only download entry points. The page shows a verified CTA only when a signed APK matches the pinned manifest; otherwise it shows an honest unavailable state.
- Release steps, required owner-provided signing variables, Asset Links generation, GitHub Releases staging and security rules are in `docs/android-release.md`.
- Never fabricate a signing fingerprint, download URL or release. Debug-signed APKs are not publishable. The permanent release keystore is owner-controlled **outside the repository** at `%USERPROFILE%\.android\jobpilot-release-key.jks`; it must never be copied into the repo or uploaded to GitHub.
