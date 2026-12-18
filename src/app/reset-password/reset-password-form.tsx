"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, CircleAlert, CircleCheck, Eye, EyeOff } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/form-controls";
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_RULES,
  RESET_LINK_INVALID_MESSAGE,
  confirmPasswordReset,
  stripTokenFromAddressBar,
  validateNewPassword,
} from "@/lib/auth-pages";
import { cn } from "@/lib/utils";

type Status = "form" | "done" | "invalid";

export function ResetPasswordForm({ token }: { token: string | null }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<Status>(token ? "form" : "invalid");
  const statusRef = useRef<HTMLDivElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  // The token has been read into memory (prop); remove it from the
  // address bar so it does not linger in history or copied URLs.
  // Page load itself never calls the confirm endpoint.
  useEffect(() => {
    stripTokenFromAddressBar();
  }, []);

  useEffect(() => {
    if (status !== "form") statusRef.current?.focus();
  }, [status]);

  const checks = PASSWORD_RULES.map((rule) => ({ ...rule, ok: rule.test(password) }));
  const { passwordError, confirmError } = validateNewPassword(password, confirm);
  const showPasswordError = touched && passwordError;
  const showConfirmError = touched && confirmError;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (loading || !token) return;
    setTouched(true);
    if (passwordError) {
      passwordRef.current?.focus();
      return;
    }
    if (confirmError) {
      confirmRef.current?.focus();
      return;
    }
    setLoading(true);
    setError("");
    // The one and only place the token leaves the page: the confirm POST.
    const result = await confirmPasswordReset(token, password);
    setLoading(false);
    if (result.ok) {
      setPassword("");
      setConfirm("");
      setStatus("done");
    } else if (result.status === 400) {
      // Client validation already enforces the password policy, so a 400
      // here is the generic invalid/expired/used-link response.
      setStatus("invalid");
    } else {
      setError(result.error || "Unable to reset your password. Please try again.");
    }
  }

  if (status === "done") {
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
            <p className="font-medium">Your password has been reset.</p>
            <p className="mt-1 text-muted-foreground">
              Sign in with your new password. For your security, you have been signed out on all devices.
            </p>
          </div>
        </div>
        <Link href="/login" className={cn(buttonVariants(), "w-full")}>
          Sign in
        </Link>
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
            <p className="font-medium text-destructive">{RESET_LINK_INVALID_MESSAGE}</p>
            <p className="mt-1 text-muted-foreground">
              Reset links can be used once and expire after 1 hour. Request a new link and use the most recent email.
            </p>
          </div>
        </div>
        <Link href="/forgot-password" className={cn(buttonVariants(), "w-full")}>
          Request a new reset link
        </Link>
        <Link href="/login" className={cn(buttonVariants({ variant: "ghost" }), "w-full")}>
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form className="mt-8 space-y-5" onSubmit={submit} noValidate>
      <div className="space-y-2">
        <Label htmlFor="new-password">New password</Label>
        <div className="relative">
          <Input
            ref={passwordRef}
            id="new-password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="Create a new password"
            className="pr-11"
            maxLength={PASSWORD_MAX_LENGTH}
            aria-invalid={Boolean(showPasswordError)}
            aria-describedby={showPasswordError ? "password-requirements new-password-error" : "password-requirements"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
        <ul id="password-requirements" className="space-y-1.5 pt-1" aria-label="Password requirements">
          {checks.map((check) => (
            <li key={check.label} className={cn("flex items-center gap-2 text-xs transition-colors", check.ok ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>
              <span className={cn("grid h-4 w-4 shrink-0 place-items-center rounded-full border", check.ok ? "border-transparent bg-emerald-600 text-white dark:bg-emerald-400 dark:text-[#06251e]" : "border-input")}>
                {check.ok ? <Check className="h-2.5 w-2.5" aria-hidden="true" /> : null}
              </span>
              {check.label}
            </li>
          ))}
        </ul>
        {showPasswordError ? (
          <p id="new-password-error" className="flex items-center gap-1.5 text-xs text-destructive">
            <CircleAlert className="h-3.5 w-3.5" aria-hidden="true" /> {passwordError}
          </p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="confirm-password">Confirm new password</Label>
        <Input
          ref={confirmRef}
          id="confirm-password"
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          placeholder="Repeat your new password"
          maxLength={PASSWORD_MAX_LENGTH}
          aria-invalid={Boolean(showConfirmError)}
          aria-describedby={showConfirmError ? "confirm-password-error" : undefined}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          required
        />
        {showConfirmError ? (
          <p id="confirm-password-error" className="flex items-center gap-1.5 text-xs text-destructive">
            <CircleAlert className="h-3.5 w-3.5" aria-hidden="true" /> {confirmError}
          </p>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="flex items-start gap-1.5 rounded-xl border border-destructive/25 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {error}
        </p>
      ) : null}

      <Button className="w-full" disabled={loading}>
        {loading ? "Resetting…" : "Reset password"}
      </Button>
    </form>
  );
}
