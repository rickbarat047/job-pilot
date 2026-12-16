import { describe, expect, it } from "vitest";
import {
  androidVersionLabel,
  parseAndroidRelease,
  requiresLocalApk,
  resolveAndroidDownloadUrl,
} from "./android-release";

const sha = "a".repeat(64);
const signer = "b".repeat(64);

function validManifest() {
  return {
    status: "ready",
    packageId: "ai.jobpilot.android",
    fileName: "jobpilot-android-1.apk",
    versionName: "1.0.0",
    versionCode: 1,
    minSdk: 24,
    targetSdk: 36,
    sizeBytes: 1024,
    sha256: sha,
    signerSha256: signer,
    createdAtUtc: "2026-12-05T00:00:00.000Z",
  };
}

describe("android release manifest", () => {
  it("accepts a verified local-release manifest", () => {
    const release = parseAndroidRelease(validManifest());
    expect(release).not.toBeNull();
    expect(resolveAndroidDownloadUrl(release!)).toBe("/downloads/jobpilot-android-1.apk");
  });

  it("accepts an HTTPS download URL on an allowed origin", () => {
    const release = parseAndroidRelease(
      {
        ...validManifest(),
        downloadUrl:
          "https://github.com/rickbarat047/job-pilot/releases/download/android-v1/jobpilot-android-1.apk",
      },
      { allowedDownloadOrigins: ["https://github.com"] },
    );
    expect(release).not.toBeNull();
    expect(resolveAndroidDownloadUrl(release!)).toContain("github.com");
  });

  it.each([
    ["disallowed origin", "https://example.com/jobpilot-android-1.apk", ["https://github.com"]],
    ["http URL", "http://github.com/jobpilot-android-1.apk", ["https://github.com"]],
    ["wrong file name", "https://github.com/other.apk", ["https://github.com"]],
    ["javascript URL", "javascript:alert(1)", ["https://github.com"]],
    ["no allowed origins", "https://github.com/jobpilot-android-1.apk", []],
  ])("rejects %s", (_label, downloadUrl, allowedDownloadOrigins) => {
    expect(
      parseAndroidRelease(
        { ...validManifest(), downloadUrl },
        { allowedDownloadOrigins: allowedDownloadOrigins as string[] },
      ),
    ).toBeNull();
  });

  it.each([
    ["wrong status", { status: "draft" }],
    ["wrong package", { packageId: "com.example.app" }],
    ["bad checksum", { sha256: "not-a-sha" }],
    ["negative size", { sizeBytes: -1 }],
    ["missing version code", { versionCode: undefined }],
  ])("rejects %s", (_label, patch) => {
    expect(parseAndroidRelease({ ...validManifest(), ...patch })).toBeNull();
  });

  it("only requires a local APK when no verified external download URL is set", () => {
    expect(requiresLocalApk(parseAndroidRelease(validManifest())!)).toBe(true);
    expect(
      requiresLocalApk(
        parseAndroidRelease(
          {
            ...validManifest(),
            downloadUrl: "https://github.com/rickbarat047/job-pilot/releases/download/android-v1/jobpilot-android-1.apk",
          },
          { allowedDownloadOrigins: ["https://github.com"] },
        )!,
      ),
    ).toBe(false);
  });

  it("reports the Android version for the actual minSdk level", () => {
    expect(androidVersionLabel(24)).toContain("7.0");
    expect(androidVersionLabel(26)).toContain("8.0");
    expect(androidVersionLabel(99)).toBe("API 99");
  });
});
