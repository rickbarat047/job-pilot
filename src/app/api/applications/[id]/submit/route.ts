import { NextResponse } from "next/server";
import { AuthError, EMAIL_NOT_VERIFIED_CODE, requireApiUser, requireVerifiedUser } from "@/lib/auth";
import { getApplicationDetail, getPermissionsForUser } from "@/lib/repositories";
import { assertPermission } from "@/lib/permissions";
import { newId, nowIso, run } from "@/lib/db";
import { sendApplicationEmail } from "@/lib/email";
import { enqueueTask, workerIsOnline } from "@/lib/automation";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";
import {
  claimApprovedApplication,
  recordClaimedApplicationEvent,
  transitionClaimedApplication,
} from "@/lib/submission";

function alreadySubmitting() {
  return NextResponse.json(
    { ok: false, error: "This application is already being submitted. Check its status before trying again.", state: "Applying" },
    { status: 409 },
  );
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ip = clientIp(request);
    const rate = await checkRateLimit(`submit:${ip}`, 10, 15 * 60 * 1000);
    if (!rate.ok) {
      const status = rate.unavailable ? 503 : 429;
      const message = rate.unavailable ? "Rate limiting is unavailable. Try again later." : "Too many requests. Try again later.";
      return NextResponse.json({ error: message }, { status });
    }
    const user = requireVerifiedUser(await requireApiUser());
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const detail = await getApplicationDetail(user.id, id);
    if (!detail) return NextResponse.json({ error: "Application not found." }, { status: 404 });
    if (detail.application.state === "Applying") return alreadySubmitting();
    if (detail.application.state !== "Approved") return NextResponse.json({ error: "Approve the application before submitting." }, { status: 400 });

    const permissions = await getPermissionsForUser(user.id);
    // Users can explicitly choose browser automation for jobs whose canonical
    // source is "external" (Greenhouse, Lever, Ashby, SmartRecruiters, ...).
    const requestedMethod = typeof body.method === "string" ? body.method : "";
    const method = requestedMethod === "browser" ? "browser" : (detail.job.method || detail.application.method || "external");
    const now = nowIso();

    if (method === "email") {
      assertPermission(permissions, "send_recruiter_email");
      if (!detail.email?.to) return NextResponse.json({ error: "No recruiter email is available for this application." }, { status: 400 });
      // Demo mode never sends and never changes state; say so truthfully
      // instead of claiming the application and then failing it.
      if (permissions.demoMode) {
        return NextResponse.json(
          { ok: false, error: "Demo mode is enabled; no email was sent.", status: "simulated", state: "Approved" },
          { status: 400 },
        );
      }
      // Atomic claim BEFORE sending: only the winning request may send.
      if (!await claimApprovedApplication(user.id, id, "email")) return alreadySubmitting();
      const attachments = detail.documents
        .filter((doc) => doc.kind === "resume" || doc.kind === "cover_letter")
        .map((doc) => ({ filename: doc.filename, path: doc.path }));
      let result;
      try {
        result = await sendApplicationEmail({
          userId: user.id,
          applicationId: id,
          to: detail.email.to,
          subject: detail.email.subject,
          body: detail.email.body,
          attachments,
          demoMode: permissions.demoMode,
        });
      } catch (error) {
        // The send itself blew up after the claim: land in the truthful,
        // retryable failed state instead of staying stuck in Applying.
        const message = error instanceof Error ? error.message : "Email submission failed.";
        await transitionClaimedApplication(user.id, id, "Application Failed", "application.failed", { error: message, status: "failed" });
        return NextResponse.json({ ok: false, error: message, status: "failed", state: "Application Failed" }, { status: 400 });
      }
      if (result.ok) {
        await transitionClaimedApplication(user.id, id, "Applied", "application.submitted_email", { messageId: result.messageId });
        return NextResponse.json({ ok: true, state: "Applied", method: "email" });
      }
      if (result.status === "simulated" || result.status === "blocked") {
        // No real attempt reached an employer (demo simulation, or email is
        // not configured): return to Approved so the user can submit again
        // once the blocker is removed. Never report this as success.
        await transitionClaimedApplication(user.id, id, "Approved", "application.submission_blocked", { error: result.error, status: result.status });
        return NextResponse.json({ ok: false, error: result.error, status: result.status, state: "Approved" }, { status: 400 });
      }
      await transitionClaimedApplication(user.id, id, "Application Failed", "application.failed", { error: result.error, status: result.status });
      return NextResponse.json({ ok: false, error: result.error, status: result.status, state: "Application Failed" }, { status: 400 });
    }

    if (method === "browser") {
      assertPermission(permissions, "submit_application");
      if (permissions.demoMode) {
        return NextResponse.json({ error: "Demo mode is enabled. Turn it off in Settings before submitting real applications." }, { status: 400 });
      }
      if (!await workerIsOnline()) {
        return NextResponse.json({ ok: false, error: "Browser automation worker is offline. Open the official application page and complete it manually.", fallback: "manual" }, { status: 503 });
      }
      // Atomic claim BEFORE enqueueing: only the winning request may queue a
      // browser submission task for this application.
      if (!await claimApprovedApplication(user.id, id, "browser")) return alreadySubmitting();
      let taskId: string;
      try {
        taskId = await enqueueTask(user.id, "browser-apply", { applicationId: id, jobId: detail.application.jobId, submit: true }, 2);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unable to queue browser submission.";
        await transitionClaimedApplication(user.id, id, "Application Failed", "application.failed", { error: message, status: "enqueue_failed" });
        return NextResponse.json({ ok: false, error: message, state: "Application Failed" }, { status: 503 });
      }
      await recordClaimedApplicationEvent(user.id, id, "application.browser_queued", { taskId });
      return NextResponse.json({ ok: true, state: "Applying", method: "browser", taskId });
    }

    // External/manual submission: never claim success automatically.
    await run("INSERT INTO application_events (id, application_id, user_id, event_type, from_state, to_state, detail, created_at) VALUES (?, ?, ?, 'application.opened_for_manual_submission', 'Approved', 'Approved', ?, ?)", [newId("evt"), id, user.id, JSON.stringify({ applicationUrl: detail.job.applicationUrl }), now]);
    return NextResponse.json({ ok: true, state: "Approved", method: "external", requiresManual: true, applicationUrl: detail.job.applicationUrl });
  } catch (error) {
    if (error instanceof AuthError && error.code === EMAIL_NOT_VERIFIED_CODE) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to submit." }, { status: 400 });
  }
}
