import { NextResponse } from "next/server";
import { z } from "zod";
import { refreshMobileSession } from "@/lib/mobile-auth";
import { mobileErrorResponse } from "@/lib/mobile-http";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";

const refreshSchema = z.object({ refreshToken: z.string().min(10).max(512) });

/** Rotate a refresh token; reuse of a rotated token revokes the device session. */
export async function POST(request: Request) {
  try {
    const ip = clientIp(request);
    const rate = await checkRateLimit(`mobile-refresh:${ip}`, 30, 15 * 60 * 1000);
    if (!rate.ok) {
      return NextResponse.json(
        { error: rate.unavailable ? "Rate limiting is unavailable. Try again later." : "Too many attempts. Try again later." },
        { status: rate.unavailable ? 503 : 429 },
      );
    }
    const input = refreshSchema.parse(await request.json());
    const tokens = await refreshMobileSession(input.refreshToken);
    return NextResponse.json({
      sessionId: tokens.sessionId,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      accessExpiresAt: tokens.accessExpiresAt,
      refreshExpiresAt: tokens.refreshExpiresAt,
    });
  } catch (error) {
    return mobileErrorResponse(error);
  }
}
