import { NextResponse } from "next/server";
import { z } from "zod";
import { AuthError } from "@/lib/auth";
import { assertPasswordResetSameOrigin, confirmPasswordReset } from "@/lib/password-reset";
import { clientIp } from "@/lib/rate-limit";

// POST-only consumption: mail scanners and link prefetchers issue GETs, and
// a GET must never consume a token. This route exports no GET handler, so
// Next.js answers GET with 405. The Slice C page renders a form on GET and
// only this explicit POST consumes the token.
const confirmSchema = z.object({
  token: z.string().min(1).max(256),
  password: z.string().min(1).max(128, "Password must be at most 128 characters."),
});

const GENERIC_INVALID = {
  error: "This reset link is invalid or has expired. Request a new one.",
};

export async function POST(request: Request) {
  try {
    assertPasswordResetSameOrigin(request);
    const body = await request.json();
    const input = confirmSchema.parse(body);
    const outcome = await confirmPasswordReset(input.token, input.password, clientIp(request));
    if (outcome.ok) {
      // No auto-login and no redirect target from the request: the user
      // signs in again with the new password (all sessions were revoked).
      return NextResponse.json({
        ok: true,
        message: "Your password has been reset. Sign in with your new password.",
      });
    }
    if (outcome.kind === "weak_password") {
      return NextResponse.json({ error: outcome.message }, { status: 400 });
    }
    return NextResponse.json(GENERIC_INVALID, { status: 400 });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? "Invalid input." },
        { status: 400 },
      );
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid input." }, { status: 400 });
    }
    console.error("[password-reset] unexpected failure handling reset confirmation.");
    return NextResponse.json(
      { error: "Unable to reset your password. Please try again." },
      { status: 500 },
    );
  }
}
