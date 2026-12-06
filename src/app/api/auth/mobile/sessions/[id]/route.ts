import { NextResponse } from "next/server";
import { revokeMobileSession } from "@/lib/mobile-auth";
import { mobileErrorResponse, requireMobileContext } from "@/lib/mobile-http";

/** Revoke one device session. Ownership is enforced; unknown ids return 404. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const context = await requireMobileContext(request);
    const { id } = await params;
    const revoked = await revokeMobileSession(id, context.user.id);
    if (!revoked) return NextResponse.json({ error: "Session not found." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return mobileErrorResponse(error);
  }
}
