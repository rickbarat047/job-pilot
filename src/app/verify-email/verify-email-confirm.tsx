"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck, MailCheck } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { ResendVerificationButton } from "@/components/verify-email-banner";
import {
  VERIFY_LINK_INVALID_MESSAGE,
  confirmEmailVerification,
  fetchEmailVerified,
  stripTokenFromAddressBar,
} from "@/lib/auth-pages";
import { cn } from "@/lib/utils";

type Status = "confirm" | "confirming" | "success" | "invalid" | "error";

export function VerifyEmailConfirm({ token }: { token: string | null }) {
  const [status, setStatus] = useState<Status>(token ? "confirm" : "invalid");
  const [error, setError] = useState("");
  // Signed-in verification state: true/false when signed in, null when
  // signed out or unknown. Drives the already-verified state and whether
  // a resend button can be offered (resend requires a session).
  const [signedInVerified, setSignedInVerified] = useState<boolean | null>(null);
  const statusRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Token is held in memory (prop); remove it from the address bar.
    // Page load itself never calls the confirm endpoint — only the
    // explicit button click below does (scanner/prefetch safe).
    stripTokenFromAddressBar();
    let active = true;
    void fetchEmailVerified().then((value) => {
      if (active) setSignedInVerified(value);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (status === "success" || status === "invalid") statusRef.current?.focus();
  }, [status]);

  async function confirm() {
    if (!token || status === "confirming") return;
    setStatus("confirming");
    setError("");
    // The one and only place the token leaves the page: the confirm POST.
    const result = await confirmEmailVerification(token);
    if (result.ok) {
      setStatus("success");
      if (signedInVerified === false) setSignedInVerified(true);
    } else if (result.status === 400) {
      setStatus("invalid");
    } else {
      setStatus("error");
      setError(result.error || "Unable to verify your email address. Please try again.");
    }
  }

  if (status === "success") {
    return (
      <div className="mt-8 space-y-5">
        <div
          ref={statusRef}
          tabIndex={-1}
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-600/25 bg-emerald-600/5 px-3.5 py-3 text-sm outline-none"
        >
          <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <div>
            <p className="font-medium">Your email address has been verified.</p>
            <p className="mt-1 text-muted-foreground">
              {signedInVerified !== null
                ? "You can now upload your CV, run discovery, tailor applications and submit."
                : "Sign in to continue your job search."}
            </p>
          </div>
        </div>
        {signedInVerified !== null ? (
          <Link href="/dashboard" className={cn(buttonVariants(), "w-full")}>
            Continue to JobPilot
          </Link>
        ) : (
          <Link href="/login" className={cn(buttonVariants(), "w-full")}>
            Sign in
          </Link>
        )}
      </div>
    );
  }

  if (status === "invalid") {
    return (
      <div className="mt-8 space-y-5">
        <div
          ref={statusRef}
          tabIndex={-1}
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-sm outline-none"
        >
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <div>
            <p className="font-medium text-destructive">{VERIFY_LINK_INVALID_MESSAGE}</p>
            <p className="mt-1 text-muted-foreground">
              Verification links can be used once and expire after 24 hours.
              {signedInVerified === true
                ? " The account you are signed in with is already verified."
                : signedInVerified === false
                  ? " Request a new link below and use the most recent email."
                  : " Sign in and request a new link from the banner at the top of the page."}
            </p>
          </div>
        </div>
        {signedInVerified === false ? (
          <ResendVerificationButton />
        ) : signedInVerified === true ? (
          <Link href="/dashboard" className={cn(buttonVariants(), "w-full")}>
            Continue to JobPilot
          </Link>
        ) : (
          <Link href="/login" className={cn(buttonVariants(), "w-full")}>
            Sign in
          </Link>
        )}
      </div>
    );
  }

  // Confirm state (also covers the transient-error retry).
  return (
    <div className="mt-8 space-y-5">
      {signedInVerified === true ? (
        <div role="status" className="flex items-start gap-2.5 rounded-xl border border-emerald-600/25 bg-emerald-600/5 px-3.5 py-3 text-sm">
          <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <p>
            <span className="font-medium">You are signed in with a verified email address.</span>{" "}
            <span className="text-muted-foreground">If this link was for a different account, you can still confirm it below.</span>
          </p>
        </div>
      ) : (
        <p className="flex items-start gap-2.5 text-sm text-muted-foreground">
          <MailCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Press the button below to confirm this is your email address. The link can be used once and expires
            24 hours after it was sent.
          </span>
        </p>
      )}

      {status === "error" && error ? (
        <p role="alert" className="flex items-start gap-1.5 rounded-xl border border-destructive/25 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {error}
        </p>
      ) : null}

      <Button type="button" className="w-full" onClick={confirm} disabled={status === "confirming"}>
        {status === "confirming" ? "Verifying…" : "Verify my email"}
      </Button>

      {signedInVerified === true ? (
        <Link href="/dashboard" className={cn(buttonVariants({ variant: "ghost" }), "w-full")}>
          Continue to JobPilot
        </Link>
      ) : null}
    </div>
  );
}
