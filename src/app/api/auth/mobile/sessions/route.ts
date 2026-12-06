import { NextResponse } from "next/server";
import { listMobileSessions } from "@/lib/mobile-auth";
import { mobileErrorResponse, requireMobileContext } from "@/lib/mobile-http";

/** List the user's active device sessions; the caller's session is marked. */
export async function GET(request: Request) {
  try {
    const context = await requireMobileContext(request);
    const sessions = await listMobileSessions(context.user.id, context.sessionId);
    return NextResponse.json({ sessions });
  } catch (error) {
    return mobileErrorResponse(error);
  }
}
