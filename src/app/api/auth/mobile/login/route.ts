import { NextResponse } from "next/server";
import { z } from "zod";
import { audit, authenticate } from "@/lib/auth";
import { nowIso, run } from "@/lib/db";
import { createMobileSession } from "@/lib/mobile-auth";
import { mobileErrorResponse } from "@/lib/mobile-http";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  deviceName: z.string().max(120).optional(),
});

/** Native login: no browser Origin header and no cookie session. */
export async function POST(request: Request) {
  try {
    const ip = clientIp(request);
    const rate = await checkRateLimit(`mobile-login:${ip}`, 10, 15 * 60 * 1000);
    if (!rate.ok) {
      return NextResponse.json(
        { error: rate.unavailable ? "Rate limiting is unavailable. Try again later." : "Too many attempts. Try again later." },
        { status: rate.unavailable ? 503 : 429 },
      );
    }
    const input = loginSchema.parse(await request.json());
    const user = await authenticate(input.email, input.password);
    if (!user) return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });

    const tokens = await createMobileSession(user.id, input.deviceName ?? "Android device");
    try {
      await run("UPDATE users SET login_count = COALESCE(login_count, 0) + 1, last_login_at = ?, updated_at = ? WHERE id = ?", [nowIso(), nowIso(), user.id]);
      await audit(user.id, "user.login", "user", user.id, { ip, client: "android" });
    } catch {
      // Login tracking must never block a valid sign-in.
    }
    return NextResponse.json({
      user: { id: user.id, email: user.email, name: user.name },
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
