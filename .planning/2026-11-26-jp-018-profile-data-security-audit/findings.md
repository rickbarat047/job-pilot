# Findings â€” JP-018 Profile/Data Security Audit

## Scope (from user spec)
Audit and fix concrete, reachable risks in:

- Profile creation/update/storage and profile picture upload.
- Uploaded files and AI document generation.
- Browser worker access to documents.
- Authentication/session handling and rate limiting.
- PII leakage in API responses and logs.

## Investigation status
Phase 1 in progress. Two read-only audits are running:

- Profile/upload/storage/document/PII audit (subagent `ses_de94c70c8ffeLWgyV1f7zgGPmm`).
- Auth/session/rate-limit audit (subagent `ses_de94b9d00ffeTrFB1gSQUscFuP`).

Findings will be appended here once the audits report. Only concrete, reachable
vulnerabilities with file/line evidence will be fixed. No secrets will be read
or printed; no production data, database, credentials, employer sites, AI keys
or email services will be used.

## Decisions
- TDD: every fix gets a failing regression test first.
- No weakening of authentication, authorization, approval flow or rate limits.
- No production migrations; any DB changes must be backward-compatible and
  verified locally.
- Preserve the existing architecture and public API contracts where possible.

- 2026-11-26 — JP-018 (critical profile/data security audit). Read-only audits confirmed concrete reachable issues: `public.users` had no RLS while `scripts/setup-supabase.js` granted ALL on the public schema to PUBLIC (password hashes readable via anon PostgREST); CV uploads were written before validation; orphaned CV files survived account deletion; document GET lacked `Cache-Control: private, no-store`; worker heartbeat duplicated the token into the JSON body; `clientIp()` trusted spoofable proxy headers; `authenticate()` skipped password verification for unknown users (timing oracle); `createSession()` did not rotate an existing session (fixation). Fixes: added `supabase/migrations/0005_rls_hardening.sql` (default-deny RLS + anon/authenticated revoke on users, company_career_pages, worker_status, app_meta, company_reviews), hardened `scripts/setup-supabase.js` (no broad grant; applies 0001–0005 in order), added `src/lib/documents/upload-validation.ts` (PDF/DOCX allowlist, magic bytes, MIME/extension agreement, 10MB cap) wired into `src/app/api/profile/route.ts` BEFORE writing with failure cleanup and generic errors, made account deletion remove CV files/rows, added no-store cache header, removed worker token from heartbeat body, gated proxy-header trust behind `TRUST_PROXY_HEADERS=1`, pruned rate-limit buckets, added dummy-hash verification and session rotation. TDD RED?GREEN for upload validation (7), RLS/setup (4), account/document/worker-token (40), plus auth/rate-limit security tests. Fresh full verification: `npm ci` PASS; typecheck PASS; lint 0 errors / 26 pre-existing warnings; `npm test` 36 files / 232 passed / 3 skipped; `npm run build` PASS. No production DB, data, credentials, secrets, employers or emails used; migration 0005 was authored only, not applied to production. Residual risks: migration must be applied by an operator; service-role bypass is intentional; cleanup covers uploaded_resumes but not all generated documents; some claim/result bodies still carry worker token; schema drift remains partially documented.
