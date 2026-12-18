import type { Metadata } from "next";
import Link from "next/link";
import { AuthPageShell } from "@/components/auth-page-shell";
import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata: Metadata = {
  title: "Forgot password",
  robots: { index: false, follow: false },
};

export default function ForgotPasswordPage() {
  return (
    <AuthPageShell
      title="Forgot your password?"
      description="Enter the email address you signed up with and we will send you a link to set a new password."
      footer={
        <p>
          Remembered it?{" "}
          <Link href="/login" className="inline-block py-2 -my-2 font-medium text-primary hover:underline">
            Back to sign in
          </Link>
        </p>
      }
    >
      <ForgotPasswordForm />
    </AuthPageShell>
  );
}
