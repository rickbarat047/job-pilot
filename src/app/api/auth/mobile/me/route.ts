import { NextResponse } from "next/server";
import { mobileErrorResponse, requireMobileContext } from "@/lib/mobile-http";

/** Restore the authenticated user after an app restart. */
export async function GET(request: Request) {
  try {
    const context = await requireMobileContext(request);
    return NextResponse.json({ user: context.user, sessionId: context.sessionId });
  } catch (error) {
    return mobileErrorResponse(error);
  }
}
