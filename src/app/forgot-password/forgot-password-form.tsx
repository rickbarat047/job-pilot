"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/form-controls";
import { FORGOT_PASSWORD_SUCCESS_MESSAGE, isValidEmailFormat, requestPasswordReset } from "@/lib/auth-pages";
import { cn } from "@/lib/utils";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const successRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (sent) successRef.current?.focus();
  }, [sent]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (loading) return;
    if (!isValidEmailFormat(email)) {
      setEmailError("Enter a valid email address.");
      return;
    }
    setEmailError("");
    setLoading(true);
    setError("");
    const result = await requestPasswordReset(email);
    setLoading(false);
    if (result.ok) {
      // Enumeration-safe: this exact copy is shown whether or not an
      // account exists for the address (the endpoint is generic too).
      setSent(true);
    } else {
      setError("Something went wrong. Please check your connection and try again.");
    }
  }

  if (sent) {
    return (
      <div className="mt-8 space-y-5">
        <div
          ref={successRef}
          tabIndex={-1}
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-600/25 bg-emerald-600/5 px-3.5 py-3 text-sm outline-none"
        >
          <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <div>
            <p className="font-medium">{FORGOT_PASSWORD_SUCCESS_MESSAGE}</p>
            <p className="mt-1 text-muted-foreground">
              Check your inbox and spam folder. The link expires in 1 hour and can be used once.
            </p>
          </div>
        </div>
        <Link href="/login" className={cn(buttonVariants(), "w-full")}>
          Back to sign in
        </Link>
        <Button
          type="button"
          variant="ghost"
          className="w-full"
          onClick={() => {
            setSent(false);
            setEmail("");
          }}
        >
          Use a different email
        </Button>
      </div>
    );
  }

  return (
    <form className="mt-8 space-y-5" onSubmit={submit} noValidate>
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@example.com"
          aria-invalid={Boolean(emailError)}
          aria-describedby={emailError ? "email-error" : undefined}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (emailError) setEmailError("");
          }}
          required
        />
        {emailError ? (
          <p id="email-error" className="flex items-center gap-1.5 text-xs text-destructive">
            <CircleAlert className="h-3.5 w-3.5" aria-hidden="true" /> {emailError}
          </p>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="flex items-start gap-1.5 rounded-xl border border-destructive/25 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {error}
        </p>
      ) : null}

      <Button className="w-full" disabled={loading}>
        {loading ? "Sending…" : "Send reset link"}
      </Button>
    </form>
  );
}
