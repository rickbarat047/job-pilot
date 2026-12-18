import { NextResponse } from "next/server";
import { z } from "zod";
import { AuthError } from "@/lib/auth";
import { assertPasswordResetSameOrigin, requestPasswordReset } from "@/lib/password-reset";
import { clientIp } from "@/lib/rate-limit";

// Bounded string only, deliberately not z.string().email(): a malformed
// address gets the same generic response as an unknown one, so this endpoint
// is not an account-existence oracle in any direction.
const requestSchema = z.object({ email: z.string().max(254) });

const GENERIC_RESPONSE = {
  ok: true,
  message: "If an account exists for that email, a reset link is on its way.",
};

export async function POST(request: Request) {
  try {
    assertPasswordResetSameOrigin(request);
    const body = await request.json();
    const input = requestSchema.parse(body);
    await requestPasswordReset(input.email, clientIp(request));
    return NextResponse.json(GENERIC_RESPONSE);
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof z.ZodError || error instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid input." }, { status: 400 });
    }
    // Any other failure (e.g. database) still returns the generic response:
    // a distinguishable error here could leak whether the account exists.
    // The failure is logged loudly for operators instead.
    console.error("[password-reset] unexpected failure handling reset request.");
    return NextResponse.json(GENERIC_RESPONSE);
  }
}
