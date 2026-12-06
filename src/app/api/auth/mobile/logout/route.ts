import { NextResponse } from "next/server";
import { revokeMobileSession } from "@/lib/mobile-auth";
import { mobileErrorResponse, requireMobileContext } from "@/lib/mobile-http";

/** Log out the current device by revoking its session and all its tokens. */
export async function POST(request: Request) {
  try {
    const context = await requireMobileContext(request);
    await revokeMobileSession(context.sessionId, context.user.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return mobileErrorResponse(error);
  }
}
