import path from "node:path";
import { NextResponse } from "next/server";
import { AuthError, requireApiUser, destroySession } from "@/lib/auth";
import { all, get, run, nowIso } from "@/lib/db";
import { deleteFile } from "@/lib/storage";
import { getProfile, getPreferences } from "@/lib/repositories";

interface StoragePathAudit {
  /** Normalised keys that are safe to delete. */
  paths: string[];
  /** Non-empty references that could not be proven to belong to this user. */
  rejectedPaths: string[];
}

/**
 * Storage is namespaced as `users/<id>/...`. Never pass a path to deleteFile
 * unless it resolves inside the authenticated user's own namespace: a bad row
 * (or a crafted path) must never be able to remove another user's documents.
 *
 * Absent references (null/undefined/empty) are normal for optional columns and
 * are skipped. Any other value that cannot be proven owned is reported so the
 * caller aborts the whole deletion: silently dropping it would orphan a file
 * holding PII once the user row (and its metadata) is cascaded away.
 */
function auditStoragePaths(userId: string, candidates: unknown[]): StoragePathAudit {
  const prefix = `users/${userId}/`;
  const paths = new Set<string>();
  const rejectedPaths: string[] = [];
  for (const candidate of candidates) {
    if (candidate === null || candidate === undefined || candidate === "") continue;
    if (typeof candidate !== "string") {
      rejectedPaths.push(`<unexpected ${typeof candidate} value>`);
      continue;
    }
    if (candidate.includes("\\") || candidate.includes("\u0000")) {
      rejectedPaths.push(candidate);
      continue;
    }
    const normalized = path.posix.normalize(candidate);
    const owned =
      !path.posix.isAbsolute(normalized) &&
      normalized.startsWith(prefix) &&
      normalized !== prefix &&
      normalized !== `users/${userId}` &&
      !normalized.split("/").includes("..");
    if (owned) paths.add(normalized);
    else rejectedPaths.push(candidate);
  }
  return { paths: [...paths], rejectedPaths };
}

export async function GET() {
  try {
    const user = await requireApiUser();
    const profile = await getProfile(user.id);
    const preferences = await getPreferences(user.id);
    const applications = Number((await get<{ c: number | string }>("SELECT COUNT(*) as c FROM applications WHERE user_id = ?", [user.id]))?.c ?? 0);
    const jobs = Number((await get<{ c: number | string }>("SELECT COUNT(*) as c FROM job_matches WHERE user_id = ?", [user.id]))?.c ?? 0);
    return NextResponse.json({ exportedAt: nowIso(), user: { id: user.id, email: user.email, name: user.name }, profile, preferences, counts: { applications, matchedJobs: jobs } });
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}

export async function DELETE() {
  try {
    const user = await requireApiUser();
    // Collect every file this user owns. A soft-deleted user row alone leaves
    // PII (uploaded CVs, tailored resumes, cover letters, attachments) on disk.
    const [resumes, resumeVersions, applicationDocuments] = await Promise.all([
      all<{ storage_path: string }>(
        "SELECT storage_path FROM uploaded_resumes WHERE user_id = ?",
        [user.id],
      ),
      all<{ file_pdf_path: string | null; file_docx_path: string | null }>(
        "SELECT file_pdf_path, file_docx_path FROM resume_versions WHERE user_id = ?",
        [user.id],
      ),
      all<{ path: string }>(
        "SELECT d.path FROM application_documents d JOIN applications a ON a.id = d.application_id WHERE a.user_id = ?",
        [user.id],
      ),
    ]);

    // Ownership check + dedupe: the same generated PDF is referenced by both
    // resume_versions and application_documents.
    const { paths, rejectedPaths } = auditStoragePaths(user.id, [
      ...resumes.map((resume) => resume.storage_path),
      ...resumeVersions.flatMap((version) => [version.file_pdf_path, version.file_docx_path]),
      ...applicationDocuments.map((document) => document.path),
    ]);

    // Fail closed. Every metadata row is about to be cascaded away, so a
    // reference we cannot delete would leave an orphaned file with PII and no
    // row left that could identify it for a later retry or audit.
    if (rejectedPaths.length > 0) {
      console.error(
        "[account-cleanup] unsafe storage reference",
        JSON.stringify({ userId: user.id, rejectedPaths }),
      );
      return NextResponse.json(
        { error: "Unable to delete stored documents. Please try again." },
        { status: 503 },
      );
    }

    // Keep the account and its metadata if any file cannot be removed. The
    // user can retry, and the remaining rows still identify every file.
    const failedPaths: string[] = [];
    for (const relativePath of paths) {
      try {
        await deleteFile(relativePath);
      } catch {
        failedPaths.push(relativePath);
      }
    }
    if (failedPaths.length > 0) {
      console.error(
        "[account-cleanup] storage deletion failed",
        JSON.stringify({ userId: user.id, failedPaths }),
      );
      return NextResponse.json(
        { error: "Unable to delete stored documents. Please try again." },
        { status: 503 },
      );
    }

    // Both the local and production schemas declare user-owned rows with
    // ON DELETE CASCADE. Deleting this authenticated user row removes the
    // account, profile, sessions, applications, preferences, and audit data.
    await run("DELETE FROM users WHERE id = ?", [user.id]);
    // The row is already gone and the cascade invalidates every session, so a
    // cookie-clearing failure must not turn a successful deletion into a false
    // error response.
    try {
      await destroySession();
    } catch {
      console.error(
        "[account-cleanup] session cleanup failed after deletion",
        JSON.stringify({ userId: user.id }),
      );
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    // Auth failures are client errors with their own status. Everything else
    // reaching this point is an unexpected server failure — a 400 incorrectly
    // told clients their request was malformed when the database or runtime
    // was actually at fault.
    if (error instanceof AuthError) {
      return NextResponse.json({ error: "Unauthorized" }, { status: error.status });
    }
    return NextResponse.json({ error: "Unable to delete account." }, { status: 500 });
  }
}
