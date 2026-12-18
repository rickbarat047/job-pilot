import type { Metadata } from "next";
import Link from "next/link";
import { AuthPageShell } from "@/components/auth-page-shell";
import { ResetPasswordForm } from "./reset-password-form";

export const metadata: Metadata = {
  title: "Reset password",
  robots: { index: false, follow: false },
};

/**
 * Landing page for the emailed reset link (/reset-password?token=…).
 * Rendering this page must never consume the token — mail scanners and
 * link prefetchers issue GETs. Only the form's explicit submit POSTs to
 * /api/auth/password-reset/confirm. The token is passed to the client
 * form in memory and stripped from the address bar after read; it is
 * never logged. Referrer-Policy: no-referrer + Cache-Control: no-store
 * for this route are set in next.config.ts.
 */
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  return (
    <AuthPageShell
      title="Set a new password"
      description="Choose a new password for your JobPilot account."
      footer={
        <p>
          Already reset it?{" "}
          <Link href="/login" className="inline-block py-2 -my-2 font-medium text-primary hover:underline">
            Sign in
          </Link>
        </p>
      }
    >
      <ResetPasswordForm token={typeof token === "string" && token ? token : null} />
    </AuthPageShell>
  );
}
