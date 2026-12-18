"use client";
import { useEffect, useState } from "react";
import { CircleAlert, MailWarning } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fetchEmailVerified, resendVerificationEmail, RESEND_VERIFICATION_MESSAGE } from "@/lib/auth-pages";
import { cn } from "@/lib/utils";

/**
 * Resend button + generic feedback, shared by the banner and the
 * /verify-email page. The endpoint only ever mails the signed-in
 * account's own address and returns one generic success shape, so the
 * feedback copy never reveals verification or rate-limit state.
 */
export function ResendVerificationButton({ className }: { className?: string }) {
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  async function resend() {
    if (sending) return;
    setSending(true);
    setFeedback("");
    setError("");
    const result = await resendVerificationEmail();
    setSending(false);
    if (result.ok) {
      setFeedback(RESEND_VERIFICATION_MESSAGE);
    } else if (result.status === 401) {
      setError("Your session has expired. Sign in again to request a new verification link.");
    } else {
      setError("Unable to resend the verification email. Please try again.");
    }
  }

  return (
    <div className={className}>
      <Button type="button" variant="outline" size="sm" onClick={resend} disabled={sending}>
        {sending ? "Sending…" : "Resend verification email"}
      </Button>
      {feedback ? (
        <p role="status" className="mt-2 text-xs text-muted-foreground">{feedback}</p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 flex items-start gap-1.5 text-xs text-destructive">
          <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * "Verify your email" banner for signed-in unverified users (Slice C).
 * Hidden for verified and grandfathered users. The app layout passes
 * `emailVerified` from the server session user; when it is not supplied
 * (e.g. onboarding, a client page) the banner reads /api/auth/me itself.
 */
export function VerifyEmailBanner({
  emailVerified,
  email,
  className,
}: {
  emailVerified?: boolean;
  email?: string;
  className?: string;
}) {
  const [fetchedVerified, setFetchedVerified] = useState<boolean | null>(null);
  const verified = emailVerified ?? fetchedVerified;

  useEffect(() => {
    if (emailVerified !== undefined) return;
    let active = true;
    void fetchEmailVerified().then((value) => {
      if (active) setFetchedVerified(value);
    });
    return () => {
      active = false;
    };
  }, [emailVerified]);

  if (verified !== false) return null;

  return (
    <section
      aria-label="Email verification"
      className={cn(
        "flex flex-col gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/[0.07] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5",
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-400">
          <MailWarning className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-medium">Verify your email address</p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            We sent a verification link to {email ? <span className="font-medium text-foreground">{email}</span> : "your email address"}.
            Verify to upload your CV, run discovery, tailor applications and submit. Check your spam folder if it has not arrived.
          </p>
        </div>
      </div>
      <ResendVerificationButton className="shrink-0 pl-11 sm:pl-0" />
    </section>
  );
}
