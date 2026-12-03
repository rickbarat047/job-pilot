# Engineering Decisions — JobPilot AI

Decisions made during the OpenCode takeover, with rationale. Preserve these unless a verified technical reason requires changing them.

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-12-03 | Use `G:\job ai` as the primary workspace | The Codex worktree is clean at the same commit and holds no unique work; the active workspace holds all uncommitted work. |
| 2026-12-03 | Do not copy files between directories and do not prune any worktree | No unique Codex work exists; copying risks destroying live unsaved work, and pruning is explicitly disallowed. |
| 2026-12-03 | Create a new isolated plan id for the takeover | The existing 20 `.planning/` plans are completed JP-series tasks and must stay intact. |
| 2026-12-03 | Preserve all uncommitted/untracked items before branching | Explicit requirement; they are the only unique product of prior development. |
| 2026-12-03 | Never use destructive Git operations or indiscriminate staging | Explicit requirement; uncommitted work is irreplaceable and secrets must never be staged. |
| 2026-12-03 | Keep the account-deletion hard delete (not a soft delete) | Both local and production schemas cascade every user-owned table, and `getSessionUser()` filters `deleted_at IS NULL`; the public deletion pages promise complete removal. |
| 2026-12-03 | Fail closed when a storage reference cannot be validated | A rejected path must abort deletion so the account and its metadata remain for retry and audit; deleting the user row first would orphan the file permanently. |
| 2026-12-03 | Clear the session best-effort after the user row is deleted | A cookie-clearing failure must not turn an already-successful deletion into a false error response; the cascade already invalidates the session. |
| 2026-12-03 | Leave the HTTP 400 catch-all unchanged in this milestone | The client only surfaces the generic message, so retry behavior is unaffected; changing status semantics would churn three unrelated tests. Recorded as a known issue. |
| 2026-12-03 | No production deployment or production data work | Explicitly unauthorized; no credentials or environment values are recorded in any continuity document. |
| 2026-12-03 | Keep engineering skills project-local under `.opencode/skills/` | JobPilot-specific conventions travel with the repository; OpenCode v2.3.2 discovers them automatically and config reload is live. |
| 2026-12-03 | Recommend, but do not remove, ephemeral `.planning/` tool state from Git in this milestone | The 144 tracked planning files are pre-existing and removal is explicitly disallowed; version durable Markdown records going forward and keep hook state local. |

## Conventions to preserve
- Next.js 16 App Router; read `node_modules/next/dist/docs/` before writing Route Handler or framework code.
- Keep security tests generic: assert no raw exception text leaks into HTTP responses.
- Use `npm.cmd` and `-ExecutionPolicy Bypass` for PowerShell scripts in this environment.
