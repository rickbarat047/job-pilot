import Link from "next/link";
import { AuthBrandPanel } from "@/components/auth-brand";

/**
 * Split-screen shell shared by the Slice C auth pages, matching the
 * existing /login and /register layout exactly (brand panel on desktop,
 * mobile brand row, centred max-w-sm column). No redesign — the new pages
 * must look like they were always part of the same flow.
 */
export function AuthPageShell({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <main className="flex min-h-dvh">
      <AuthBrandPanel />

      <div className="flex min-w-0 flex-1 flex-col px-5 py-8 sm:px-8">
        {/* Mobile-only brand */}
        <Link href="/" className="mb-auto flex items-center gap-2.5 sm:mt-2 lg:hidden" aria-label="JobPilot AI home">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-base font-bold text-primary-foreground">J</span>
          <span className="font-display text-lg font-semibold tracking-tight">JobPilot AI</span>
        </Link>

        <div className="mx-auto my-auto w-full max-w-sm py-10">
          <h1 className="font-display text-3xl font-semibold tracking-[-0.02em]">{title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{description}</p>
          {children}
          {footer ? <div className="mt-6 text-sm text-muted-foreground">{footer}</div> : null}
        </div>

        <p className="mx-auto w-full max-w-sm text-xs text-muted-foreground lg:hidden">
          <Link href="/" className="inline-block rounded-lg px-2 py-2 -ml-2 transition-colors hover:text-foreground">← Back to home</Link>
        </p>
      </div>
    </main>
  );
}
