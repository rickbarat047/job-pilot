# Development Handoff — JobPilot AI

> Mandatory continuity document. Read this and `OPENCODE_PROGRESS.md` at the start of every session, then check `git status` and the active branch.

## How to resume (checklist)
1. Read `AGENTS.md` (workspace and, for Next.js work, `node_modules/next/dist/docs/` before writing code).
2. Read this file and `OPENCODE_PROGRESS.md`.
3. Run `git status --short --branch` and confirm the active branch.
4. Read the active plan: `.planning/.active_plan` → `task_plan.md`, `findings.md`, `progress.md`.
5. Resume the highest-priority unfinished task listed in `OPENCODE_PROGRESS.md`.

## Available project skills
OpenCode v2.3.2 discovers six project-local skills from `.opencode/skills/<id>/SKILL.md`: `nextjs-app-router`, `typescript-quality`, `supabase-postgres`, `application-security`, `testing-regression`, `github-engineering`. Invoke them by ID with the `skill` tool when the task matches; see `AGENTS.md` for the inventory and usage guidelines.

## Repository
- Remote: `https://github.com/rickbarat047/job-pilot.git`
- Active workspace: `G:\job ai`
- OpenCode continuation branch: `opencode/jobpilot-continuation-20261203`
- Latest checkpoint: commit `7847922`, pushed; PR #4 https://github.com/rickbarat047/job-pilot/pull/4 (open, stacked on the still-open PR #3, do not merge)
- Prior Codex worktree: `C:\Users\rickb\.codex\worktrees\jobpilot-launch\job ai` (detached HEAD, clean, **do not prune**)

## What was inherited
Both directories were at commit `0ed30098c82caa6d02352841afb10c6d50e7a489`. The Codex worktree had **no unique work** (clean, detached, no stashes). All uncommitted and untracked work lives in the active workspace and was preserved verbatim. See `RECONCILIATION_REPORT.md` for the full comparison.

Latest completed Codex milestone: **JP-035A** — sanitize persistent worker logs (commit `0ed3009`, pushed, PR #3 open). Its plan has all phases complete. Inherited blocker: local E2E Postgres at `127.0.0.1:55432` was unavailable (`ECONNREFUSED`).

Earlier handoff chain (JP-001..JP-035A, DB-001..DB-012) is documented in `OPENCODE_PROJECT_RECOVERY.md`.

## Unfinished work at takeover (preserved, not yet committed)
- Hard-delete account deletion in `src/app/api/settings/account/route.ts` (replaces soft delete) plus resilient `deleteFile()` in `src/lib/storage.ts`.
- Updated security tests: `src/lib/account-cleanup.security.test.ts`, `src/lib/account-deletion.security.test.ts`.
- New public pages: `src/app/account-deletion/page.tsx`, `src/app/download/android/page.tsx`.
- UI/link updates: `src/app/(app)/settings/page.tsx`, `src/app/page.tsx`, `src/app/privacy/page.tsx`, `src/app/sitemap.ts`.
- Helper: `scripts/android/stage-release.ps1`.
- Planning state: `.planning/` (old JP plans untouched; new takeover plan active).

## Current priority
Milestones 1–4 are complete. Account deletion fails closed on unsafe storage references (HTTP 503), treats session cleanup as best-effort, and propagates `AuthError` status (401/403) with unexpected errors mapped to 500. The E2E runner verifies a disposable-database marker and identity, applies migrations, sanitizes child env, and exercises deletion happy/failure paths; CI adds a real postgres:16 E2E job. CI run `47370081708` is fully green (`check` 1m12s, `e2e` 1m49s), confirming real-database E2E with no production access. Next step: human review of PR #4; do not merge until review. See `OPENCODE_PROGRESS.md` for exact results and commit/PR details.

## Safety rules (do not violate)
- Never use `git reset --hard`, `git clean -fd`, force push, or history rewriting.
- Never discard or overwrite uncommitted work in either directory.
- Never print or commit credentials, tokens, private keys, or environment variable values.
- Never deploy to production or modify production infrastructure/data without explicit authorization.
- Do not merge the OpenCode pull request.

## Environment notes
- Use `npm.cmd` (the `.ps1` shim is blocked by execution policy).
- PowerShell helper scripts require `-ExecutionPolicy Bypass`.
- Baseline Node version: v26.14.0.

## Android release implementation (JP-039, 2026-12-05)

Preserved all existing uncommitted PWA/push work; the TWA download work is additive.

- `src/app/download/android/page.tsx` now derives the Android version from the APK manifest (minSdk 24 = Android 7.0 Nougat, not the previously hardcoded "8.0"), shows version/build/size/release metadata and a "Download for Android" CTA, and uses the shared validated manifest parser.
- `src/lib/android-release.ts` + tests validate manifests, allow only HTTPS allowlisted external download URLs ending in the exact file name, and map API levels to Android versions. External origins come from `ANDROID_DOWNLOAD_ALLOWED_ORIGINS`.
- `src/app/page.tsx` nav and footer now say "Download for Android".
- `android/app/build.gradle` reads release signing only from environment variables and signs the release build only when all four are present.
- `scripts/android/build-release.ps1`, `generate-assetlinks.ps1` and `publish-release.ps1` provide the repeatable build → Asset Links → GitHub Releases → staging workflow. They fail closed, never print credentials, and do not deploy.
- `docs/android-release.md` records exact owner steps. (Corrected by JP-040: the permanent owner-controlled release key now exists **outside the repository** at `%USERPROFILE%\.android\jobpilot-release-key.jks`, and the owner has confirmed a secure backup. This supersedes the earlier statement that no keystore existed.)
- `.gitignore` excludes Android build artifacts, local SDK config, APK/AAB and keystore files.

Verification to run before claiming completion: focused Vitest tests, `npm.cmd run typecheck`, full `npm.cmd test`, `npm.cmd run lint`, `npm.cmd run build`, and a debug Gradle build after the signing-config edit. Device testing was not verified if no running emulator/device was used. Do not stage or publish the PWA/Android work into the deployment PR.

### JP-039B release keystore and signed build (2026-12-05)

- Owner-authorized permanent keystore created **outside the repo** at `%USERPROFILE%\.android\jobpilot-release-key.jks`, alias `jobpilot-release` (RSA 2048, SHA256withRSA, validity 10000 days). Passwords were entered via hidden console prompts (`Read-Host -AsSecureString`) and never echoed, stored or passed as command-line arguments. `keytool -storepass:env` was used for verification.
- Certificate: Owner/Issuer `CN=JobPilot Android Release, OU=JobPilot, O=JobPilot AI, L=Unknown, ST=Unknown, C=IN`, serial `a25c4138cdfb281d`, valid 2026-12-05 → 2054-04-22, SHA-256 `28653B4DD4865CEEB370CAEB76BAB1870CC3C7A6B148DAED1F87D52BBA10541E`.
- `scripts/android/build-release.ps1` succeeded with the temporary session environment variables: signed APK `artifacts/android/jobpilot-android-1.apk` (1,130,486 bytes) and `artifacts/android/android-release.json`. `apksigner --print-certs` on the artifact matches the certificate fingerprint; APK SHA-256 is `777ba07a7ab7e34bc6c51d768332eae39f1ea0d6fc5ed495740b8d3ab32fe985`.
- `public/.well-known/assetlinks.json` was generated locally by `generate-assetlinks.ps1 -Apply` and validated (relation, namespace, package, fingerprint all correct). It has **not** been deployed.
- `publish-release.ps1` dry-run confirmed the intended stable GitHub Releases URL without publishing: `https://github.com/rickbarat047/job-pilot/releases/download/android-v1/jobpilot-android-1.apk`.
- All four `ANDROID_RELEASE_*` environment variables were cleared in the secure session's `finally` block; the agent shell shows them absent. No keystore was copied into the repo; `*.jks`/`*.keystore` and `artifacts/android/` are gitignored.
- Historical blocker (superseded by JP-039C/JP-039D): at JP-039B time there was no GitHub Release, no `public/downloads/` staging, no Vercel deployment, no production change and no commit/push. The staged manifest and source commit now exist; see below.

### JP-039C — first public release and website integration (2026-12-05)

- Owner-authorized release milestone: permanent keystore + RSA 2048/SHA256withRSA alias `jobpilot-release`, 10000-day validity, outside repo at `%USERPROFILE%\.android\jobpilot-release-key.jks`; passwords entered via hidden `Read-Host -AsSecureString` prompts only.
- Signed release APK: `artifacts/android/jobpilot-android-1.apk`, 1,130,486 bytes; APK SHA-256 `777ba07a7ab7e34bc6c51d768332eae39f1ea0d6fc5ed495740b8d3ab32fe985`; signer SHA-256 `28653B4DD4865CEEB370CAEB76BAB1870CC3C7A6B148DAED1F87D52BBA10541E`.
- Integrity: keystore/APK/manifest/Asset Links existed; manifest SHA match; assetlinks fingerprint match; apksigner signer match; debug-signed false.
- Device: disposable emulator `Medium_Phone_API_37.0`; release APK installed after uninstalling only `ai.jobpilot.android`; app opened production origin in Custom Tabs and rendered home content; Back returned to launcher; no launch errors; offline not explicitly verified; auth not tested; Custom Tabs used because production Asset Links was not yet deployed.
- Scripts: `build-release.ps1` succeeded; `generate-assetlinks.ps1 -Apply` wrote validated JSON; `publish-release.ps1` dry-run exit 0 with stable URL; publish script hardened to verify existing release asset checksum and refuse overwrite. `publish-release.ps1 -Stage` generated `public/downloads/android-release.json` and local APK; APK remained gitignored.
- Website: loader now accepts an allowlisted external `downloadUrl` and only requires a local APK checksum for self-hosted fallback; focused tests 14/14, typecheck/lint/build green; local prerender contained "Download JobPilot for Android".
- Owner keystore backup confirmation: **received** ("Yes, backed up - publish now"). The keystore itself remains outside the repo and is never uploaded.
- Curated source commit `957943b` is pushed on `opencode/jobpilot-android-twa-20261204`; PR #8 is open at https://github.com/rickbarat047/job-pilot/pull/8 with base `opencode/jobpilot-continuation-20261203`.
- GitHub Release `android-v1`: **published** at https://github.com/rickbarat047/job-pilot/releases/tag/android-v1, tag target `11c1458`, asset `jobpilot-android-1.apk` (1,130,486 bytes, SHA-256 `777ba07a…fe985` independently re-downloaded and verified). Asset Links is **not deployed** and the website is **not deployed to Production**.
- Remaining before production release: website deploy (not authorized), `/api/health`, final E2E and full completion; PR #3 production blockers were not touched. (Corrected by JP-040: GitHub Release publication is complete.)

### Current Android release state (JP-039D/JP-040, 2026-12-05)

- GitHub Release `android-v1` is **published** and the APK is publicly downloadable.
- PR #8 is **open and unmerged** (base `opencode/jobpilot-continuation-20261203`).
- Latest Android branch HEAD: `ca7fb8f`.
- Website Production deployment: **not authorized and not completed**.
- Asset Links deployment: **not done**.
- Full TWA verification (full-screen mode, authentication, offline): **pending**.
