import { NextResponse } from "next/server";
import { AuthError, requireApiUser } from "@/lib/auth";
import { resendVerificationEmail } from "@/lib/email-verification";
import { assertAuthTokenSameOrigin } from "@/lib/password-reset";
import { clientIp } from "@/lib/rate-limit";

// Authenticated resend. The request body is deliberately never read: mail
// only ever goes to the signed-in account's own address, so there is no
// enumeration or email-bombing surface. The response is one generic
// success shape for unverified, already-verified, rate-limited, and
// mail-unconfigured cases alike.
const GENERIC_RESPONSE = {
  ok: true,
  message: "If your email address still needs verification, a new verification link is on its way.",
};

export async function POST(request: Request) {
  try {
    assertAuthTokenSameOrigin(request);
    const user = await requireApiUser();
    await resendVerificationEmail(user, clientIp(request));
    return NextResponse.json(GENERIC_RESPONSE);
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[email-verification] unexpected failure handling verification resend.");
    return NextResponse.json(GENERIC_RESPONSE);
  }
}
