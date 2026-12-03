import Link from "next/link";

export const metadata = {
  title: "Delete your JobPilot account",
  description: "How to delete your JobPilot account and associated data.",
};

export default function AccountDeletionPage() {
  return (
    <main className="min-h-dvh">
      <div className="mx-auto max-w-2xl px-5 py-14 sm:px-6">
        <Link href="/" className="inline-block rounded-lg px-2 py-2 -ml-2 text-sm text-muted-foreground transition-colors hover:text-foreground">← Back to home</Link>
        <p className="mt-8 text-sm font-medium text-primary">JobPilot account controls</p>
        <h1 className="mt-2 font-display text-4xl font-semibold tracking-[-0.02em]">Delete your account</h1>
        <p className="mt-4 leading-relaxed text-muted-foreground">
          You can permanently delete your JobPilot account and associated application data from the website. This removes your profile, saved preferences, job matches, applications, uploaded CVs, generated resumes and documents, and account sessions.
        </p>
        <ol className="mt-8 list-decimal space-y-3 pl-5 text-sm leading-relaxed">
          <li><Link href="/login" className="underline underline-offset-4">Sign in</Link> to the JobPilot account you want to delete.</li>
          <li>Open <Link href="/settings" className="underline underline-offset-4">Settings</Link> and scroll to <strong>Data control</strong>.</li>
          <li>Select <strong>Delete account</strong> and confirm. If stored documents cannot be removed, the account remains available so you can retry.</li>
        </ol>
        <p className="mt-8 text-sm leading-relaxed text-muted-foreground">
          Deletion is permanent and cannot be undone. JobPilot removes the active account record and associated application data after required document cleanup succeeds.
        </p>
        <p className="mt-8 border-t border-border pt-5 text-sm text-muted-foreground">
          See our <Link href="/privacy" className="underline underline-offset-4 hover:text-foreground">Privacy policy</Link> for more information.
        </p>
      </div>
    </main>
  );
}
