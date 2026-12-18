import type { Metadata } from "next";
import Link from "next/link";
import { AuthPageShell } from "@/components/auth-page-shell";
import { VerifyEmailConfirm } from "./verify-email-confirm";

export const metadata: Metadata = {
  title: "Verify email",
  robots: { index: false, follow: false },
};

/**
 * Landing page for the emailed verification link (/verify-email?token=…).
 * Rendering this page must never consume the token — mail scanners and
 * link prefetchers issue GETs. Only the explicit button click POSTs to
 * /api/auth/verify-email. The token is passed to the client component in
 * memory and stripped from the address bar after read; it is never
 * logged. Referrer-Policy: no-referrer + Cache-Control: no-store for
 * this route are set in next.config.ts.
 */
export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  return (
    <AuthPageShell
      title="Verify your email"
      description="Confirm your email address to unlock CV upload, discovery, tailoring and applications."
      footer={
        <p>
          Wrong account?{" "}
          <Link href="/login" className="inline-block py-2 -my-2 font-medium text-primary hover:underline">
            Sign in
          </Link>
        </p>
      }
    >
      <VerifyEmailConfirm token={typeof token === "string" && token ? token : null} />
    </AuthPageShell>
  );
}
