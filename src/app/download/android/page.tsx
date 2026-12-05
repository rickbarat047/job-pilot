import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import type { Metadata } from "next";
import Link from "next/link";
import { Download, FileCheck2, Info, ShieldCheck, Smartphone } from "lucide-react";
import {
  androidVersionLabel,
  parseAndroidRelease,
  requiresLocalApk,
  resolveAndroidDownloadUrl,
  type AndroidRelease,
} from "@/lib/android-release";

export const metadata: Metadata = {
  title: "Download JobPilot for Android",
  description: "Get the native JobPilot Android app from the official website.",
  alternates: { canonical: "/download/android" },
};

function allowedDownloadOrigins(): string[] {
  const configured = process.env.ANDROID_DOWNLOAD_ALLOWED_ORIGINS;
  const candidates = [
    process.env.APP_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
    ...(configured ?? "").split(","),
  ].filter((value): value is string => Boolean(value?.trim()));

  return candidates.flatMap((candidate) => {
    try {
      return [new URL(candidate.trim()).origin];
    } catch {
      return [];
    }
  });
}

async function getVerifiedRelease(): Promise<AndroidRelease | null> {
  const downloadsPath = join(process.cwd(), "public", "downloads");
  try {
    const raw: unknown = JSON.parse(
      await readFile(join(downloadsPath, "android-release.json"), "utf8"),
    );
    const release = parseAndroidRelease(raw, {
      allowedDownloadOrigins: allowedDownloadOrigins(),
    });
    if (!release) return null;

    // GitHub Releases is the production APK host and is not committed to Git.
    // Only the self-hosted fallback needs a locally staged APK checksum check.
    if (!requiresLocalApk(release)) return release;

    const apkPath = join(downloadsPath, release.fileName);
    const [apkInfo, apkBytes] = await Promise.all([stat(apkPath), readFile(apkPath)]);
    const actualSha256 = createHash("sha256").update(apkBytes).digest("hex");
    if (
      !apkInfo.isFile() ||
      apkInfo.size !== release.sizeBytes ||
      actualSha256.toLowerCase() !== release.sha256.toLowerCase()
    ) {
      return null;
    }
    return release;
  } catch {
    return null;
  }
}

function formatSize(bytes: number) {
  return `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(bytes / (1024 * 1024))} MB`;
}

export default async function AndroidDownloadPage() {
  const release = await getVerifiedRelease();

  return (
    <main id="main" className="min-h-dvh">
      <div className="mx-auto max-w-4xl px-5 py-8 sm:px-6 sm:py-12">
        <Link href="/" className="inline-flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
          <span aria-hidden="true">←</span> JobPilot AI
        </Link>

        <section className="mt-10 overflow-hidden rounded-[2rem] border border-border bg-card shadow-[0_24px_72px_-44px_rgba(15,23,42,0.34)] sm:mt-14">
          <div className="bg-gradient-to-br from-accent/80 via-background to-card px-6 py-9 sm:px-10 sm:py-12">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-[0_12px_28px_-12px_color-mix(in_srgb,var(--primary)_65%,transparent)]">
              <Smartphone className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="mt-6 text-xs font-semibold uppercase tracking-[0.16em] text-primary">JobPilot for Android</p>
            <h1 className="mt-3 max-w-2xl font-display text-4xl font-semibold leading-tight tracking-[-0.03em] text-foreground sm:text-5xl">
              Download JobPilot for Android
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Explore matched opportunities, review role details, manage saved jobs, and prepare application drafts from the native Android app.
            </p>
          </div>

          <div className="grid gap-8 px-6 py-7 sm:px-10 sm:py-9 md:grid-cols-[1fr_0.86fr] md:items-center">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                {release ? <FileCheck2 className="h-4 w-4 text-primary" aria-hidden="true" /> : <Info className="h-4 w-4 text-primary" aria-hidden="true" />}
                {release
                  ? `Version ${release.versionName} (build ${release.versionCode})`
                  : "Website install is being prepared"}
              </div>
              {release ? (
                <>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    Signed JobPilot installer · {formatSize(release.sizeBytes)} · Android {androidVersionLabel(release.minSdk)} or later
                  </p>
                  <a
                    href={resolveAndroidDownloadUrl(release)}
                    download
                    className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-[0_14px_32px_-14px_color-mix(in_srgb,var(--primary)_60%,transparent)] transition-colors hover:bg-primary/90 sm:w-auto"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Download for Android
                  </a>
                </>
              ) : (
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
                  The download will appear here after the signed Android build and public service checks are complete. This page will not offer the development build.
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-border bg-background p-5">
              <div className="flex items-start gap-3">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                <div>
                  <h2 className="text-sm font-semibold text-foreground">A direct, signed download</h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    Check the release details before installing. Android may show a warning because this app is installed directly from a website.
                  </p>
                </div>
              </div>
              {release ? (
                <dl className="mt-5 space-y-3 border-t border-border pt-4 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <dt className="font-semibold text-foreground">Minimum Android</dt>
                      <dd className="mt-1 text-muted-foreground">{androidVersionLabel(release.minSdk)} (API {release.minSdk})</dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-foreground">Released</dt>
                      <dd className="mt-1 text-muted-foreground">{release.createdAtUtc ? new Date(release.createdAtUtc).toLocaleDateString("en-IN") : "Not recorded"}</dd>
                    </div>
                  </div>
                  <div>
                    <dt className="font-semibold text-foreground">APK SHA-256</dt>
                    <dd className="mt-1 break-all font-mono text-muted-foreground">{release.sha256.toLowerCase()}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-foreground">Signing certificate SHA-256</dt>
                    <dd className="mt-1 break-all font-mono text-muted-foreground">{release.signerSha256.toLowerCase()}</dd>
                  </div>
                </dl>
              ) : null}
            </div>
          </div>
        </section>

        <section className="mt-10 grid gap-6 sm:grid-cols-3">
          {[
            { title: "Download", text: "Save the APK from this page to your Android device." },
            { title: "Review", text: "Open the downloaded file and review Android’s source and install prompts." },
            { title: "Sign in", text: "Use your JobPilot account. Your jobs and profile remain tied to that account." },
          ].map((step, index) => (
            <div key={step.title} className="rounded-2xl border border-border bg-card p-5">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">{index + 1}</span>
              <h2 className="mt-4 text-sm font-semibold text-foreground">{step.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{step.text}</p>
            </div>
          ))}
        </section>

        <footer className="mt-10 flex flex-wrap gap-x-5 gap-y-2 border-t border-border py-6 text-sm text-muted-foreground">
          <Link href="/terms" className="rounded underline-offset-4 hover:text-foreground hover:underline">Terms</Link>
          <Link href="/privacy" className="rounded underline-offset-4 hover:text-foreground hover:underline">Privacy</Link>
          <Link href="/register" className="rounded underline-offset-4 hover:text-foreground hover:underline">Use JobPilot on the web</Link>
        </footer>
      </div>
    </main>
  );
}
