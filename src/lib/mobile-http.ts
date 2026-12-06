import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthError } from "./auth";
import {
  authenticateMobileToken,
  MobileAuthError,
  parseBearerToken,
  type MobileAuthContext,
} from "./mobile-auth";

/** Resolve the native client's bearer token, failing closed with a generic error. */
export async function requireMobileContext(request: Request): Promise<MobileAuthContext> {
  const token = parseBearerToken(request.headers.get("authorization"));
  if (!token) throw new MobileAuthError("Authentication required.", 401);
  const context = await authenticateMobileToken(token);
  if (!context) throw new MobileAuthError("Invalid or expired access token.", 401);
  return context;
}

/** Map errors to generic JSON responses without leaking internals. */
export function mobileErrorResponse(error: unknown): NextResponse {
  if (error instanceof MobileAuthError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof AuthError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof ZodError) {
    return NextResponse.json({ error: error.issues[0]?.message ?? "Invalid input." }, { status: 400 });
  }
  return NextResponse.json({ error: "Request could not be completed." }, { status: 400 });
}
