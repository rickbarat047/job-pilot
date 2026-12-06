import { NextResponse } from "next/server";
import { z } from "zod";
import { createUser } from "@/lib/auth";
import { createMobileSession } from "@/lib/mobile-auth";
import { mobileErrorResponse } from "@/lib/mobile-http";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";

const registerSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  deviceName: z.string().max(120).optional(),
});

/** Native registration: creates the account and its first device session. */
export async function POST(request: Request) {
  try {
    const ip = clientIp(request);
    const rate = await checkRateLimit(`mobile-register:${ip}`, 5, 15 * 60 * 1000);
    if (!rate.ok) {
      return NextResponse.json(
        { error: rate.unavailable ? "Rate limiting is unavailable. Try again later." : "Too many attempts. Try again later." },
        { status: rate.unavailable ? 503 : 429 },
      );
    }
    const input = registerSchema.parse(await request.json());
    const user = await createUser({ name: input.name, email: input.email, password: input.password });
    const tokens = await createMobileSession(user.id, input.deviceName ?? "Android device");
    return NextResponse.json(
      {
        user: { id: user.id, email: user.email, name: user.name },
        sessionId: tokens.sessionId,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        accessExpiresAt: tokens.accessExpiresAt,
        refreshExpiresAt: tokens.refreshExpiresAt,
      },
      { status: 201 },
    );
  } catch (error) {
    return mobileErrorResponse(error);
  }
}
