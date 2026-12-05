import { z } from "zod";

/**
 * Shared contract between the Android release manifest and the website download
 * page. Keeping it here lets server components and tests validate the same
 * rules, and keeps URLs/credentials out of the manifest itself.
 */
const sha256 = z.string().regex(/^[a-f0-9]{64}$/i);

export const androidReleaseSchema = z.object({
  status: z.literal("ready"),
  packageId: z.literal("ai.jobpilot.android"),
  fileName: z.string().regex(/^jobpilot-android-[1-9]\d*\.apk$/),
  versionName: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9.+-]*$/),
  versionCode: z.number().int().positive(),
  minSdk: z.number().int().positive(),
  targetSdk: z.number().int().positive().optional(),
  sizeBytes: z.number().int().positive(),
  sha256,
  signerSha256: sha256,
  createdAtUtc: z.string().min(1).optional(),
  downloadUrl: z.string().min(1).optional(),
});

export type AndroidRelease = z.infer<typeof androidReleaseSchema>;

export type ReleaseOriginOptions = {
  /** Absolute origins that may host the optional external APK download URL. */
  allowedDownloadOrigins?: readonly string[];
};

function normalizeOrigin(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/**
 * Validate an untrusted release manifest. An external download URL is only
 * accepted when it is HTTPS, hosted on an explicitly allowed origin, and ends
 * with the exact file name recorded in the manifest.
 */
export function parseAndroidRelease(
  input: unknown,
  options: ReleaseOriginOptions = {},
): AndroidRelease | null {
  const parsed = androidReleaseSchema.safeParse(input);
  if (!parsed.success) return null;

  const release = parsed.data;
  if (release.downloadUrl) {
    let url: URL;
    try {
      url = new URL(release.downloadUrl);
    } catch {
      return null;
    }
    if (url.protocol !== "https:") return null;
    if (!url.pathname.endsWith(`/${release.fileName}`)) return null;

    const allowed = (options.allowedDownloadOrigins ?? [])
      .map(normalizeOrigin)
      .filter((origin): origin is string => origin !== null);
    if (!allowed.includes(url.origin)) return null;
  }

  return release;
}

const ANDROID_VERSION_BY_API: Readonly<Record<number, string>> = {
  21: "5.0 (Lollipop)",
  22: "5.1 (Lollipop)",
  23: "6.0 (Marshmallow)",
  24: "7.0 (Nougat)",
  25: "7.1 (Nougat)",
  26: "8.0 (Oreo)",
  27: "8.1 (Oreo)",
  28: "9 (Pie)",
  29: "10",
  30: "11",
  31: "12",
  32: "12L",
  33: "13",
  34: "14",
  35: "15",
  36: "16",
};

/** Translate the APK's minSdk into the Android version users actually see. */
export function androidVersionLabel(apiLevel: number): string {
  return ANDROID_VERSION_BY_API[apiLevel] ?? `API ${apiLevel}`;
}

/** Local path is the default; an allowed external URL is used when present. */
export function resolveAndroidDownloadUrl(release: AndroidRelease): string {
  return release.downloadUrl ?? `/downloads/${release.fileName}`;
}

/**
 * A local APK is only required for the self-hosted fallback. An allowlisted
 * external release URL is the production host and is not committed to Git.
 */
export function requiresLocalApk(release: AndroidRelease): boolean {
  return !release.downloadUrl;
}
