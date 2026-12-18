import { NextResponse } from "next/server";
import { AuthError, EMAIL_NOT_VERIFIED_CODE, requireApiUser, requireVerifiedUser } from "@/lib/auth";
import { getApplicationDetail, getPermissionsForUser } from "@/lib/repositories";
import { assertPermission, canTransition } from "@/lib/permissions";
import { approveApplication } from "@/lib/submission";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = requireVerifiedUser(await requireApiUser());
    const { id } = await context.params;
    const permissions = await getPermissionsForUser(user.id);
    assertPermission(permissions, "submit_application");
    const detail = await getApplicationDetail(user.id, id);
    if (!detail) return NextResponse.json({ error: "Application not found." }, { status: 404 });
    const from = detail.application.state;
    if (from === "Approved") return NextResponse.json({ ok: true, state: "Approved" });
    if (!canTransition(from, "Approved")) return NextResponse.json({ error: `Cannot approve from ${from}.` }, { status: 400 });
    // Conditional transition: a concurrent state change wins, and this
    // request reports the conflict instead of overwriting it.
    if (!await approveApplication(user.id, id, from)) {
      return NextResponse.json({ ok: false, error: "This application changed state at the same time. Refresh and try again." }, { status: 409 });
    }
    return NextResponse.json({ ok: true, state: "Approved" });
  } catch (error) {
    if (error instanceof AuthError && error.code === EMAIL_NOT_VERIFIED_CODE) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to approve." }, { status: 400 });
  }
}
