import { NextResponse } from "next/server";
import { z } from "zod";
import { AuthError } from "@/lib/auth";
import { confirmEmailVerification } from "@/lib/email-verification";
import { assertAuthTokenSameOrigin } from "@/lib/password-reset";
import { clientIp } from "@/lib/rate-limit";

// POST-only consumption: mail scanners and link prefetchers issue GETs, and
// a GET must never consume a token. This route exports no GET handler, so
// Next.js answers GET with 405. The Slice C /verify-email page renders a
// confirm button on GET and only this explicit POST consumes the token.
const confirmSchema = z.object({
  token: z.string().min(1).max(256),
});

// One generic error for unknown, expired, used, wrong-purpose, and
// rate-limited tokens: no oracle distinguishing them.
const GENERIC_INVALID = {
  error: "This verification link is invalid or has expired. Sign in and request a new one.",
  code: "EMAIL_VERIFICATION_INVALID",
};

export async function POST(request: Request) {
  try {
    assertAuthTokenSameOrigin(request);
    const body = await request.json();
    const input = confirmSchema.parse(body);
    const outcome = await confirmEmailVerification(input.token, clientIp(request));
    if (outcome.ok) {
      // No auto-login, no Set-Cookie, no redirect target from the request:
      // the link may open in a different browser than the signed-in one.
      return NextResponse.json({
        ok: true,
        message: "Your email address has been verified.",
      });
    }
    return NextResponse.json(GENERIC_INVALID, { status: 400 });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof z.ZodError || error instanceof SyntaxError) {
      return NextResponse.json(GENERIC_INVALID, { status: 400 });
    }
    console.error("[email-verification] unexpected failure handling verification confirmation.");
    return NextResponse.json(
      { error: "Unable to verify your email address. Please try again." },
      { status: 500 },
    );
  }
}
