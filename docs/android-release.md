# Android TWA release workflow

The Android app is a Trusted Web Activity that opens `https://jobpilot-ai-sand.vercel.app/`.
The website remains the source of truth for authentication, data and navigation; the APK is a
thin, signed launcher. No native auth, duplicate database or fake APK is introduced.

## Current verified status (2026-12-05)

- Debug APK builds successfully from `android/` with Gradle 9.6.0 / AGP 8.9.1.
- Debug APK: package `ai.jobpilot.android`, version 1.0.0 (code 1), minSdk 24 (Android 7.0
  Nougat), targetSdk 36. Signer is `CN=Android Debug`; this is **not** releasable.
- A permanent owner-authorized release keystore now exists **outside the repository** at
  `%USERPROFILE%\.android\jobpilot-release-key.jks`, alias `jobpilot-release`. It is RSA 2048 /
  SHA256withRSA, valid 2026-12-05 to 2054-04-22. Passwords were entered through hidden console
  prompts and were never written to disk, arguments, logs or documentation.
- Certificate fingerprint (SHA-256):
  `28653B4DD4865CEEB370CAEB76BAB1870CC3C7A6B148DAED1F87D52BBA10541E`.
- A release-signed APK was built and verified: `artifacts/android/jobpilot-android-1.apk`
  (1,130,486 bytes, package `ai.jobpilot.android`, version 1.0.0/code 1, minSdk 24, targetSdk 36,
  SHA-256 `777ba07a7ab7e34bc6c51d768332eae39f1ea0d6fc5ed495740b8d3ab32fe985`). `apksigner`
  confirms the same certificate fingerprint. The artifact manifest is
  `artifacts/android/android-release.json`.
- `public/.well-known/assetlinks.json` was generated locally with the correct relation
  (`delegate_permission/common.handle_all_urls`), namespace `android_app`, package
  `ai.jobpilot.android` and the certificate fingerprint above. It has **not** been deployed.
- The GitHub Release is **published**: `android-v1` at
  https://github.com/rickbarat047/job-pilot/releases/tag/android-v1 hosts the APK publicly at
  `https://github.com/rickbarat047/job-pilot/releases/download/android-v1/jobpilot-android-1.apk`.
  The asset was independently re-downloaded (1,130,486 bytes, SHA-256
  `777ba07a7ab7e34bc6c51d768332eae39f1ea0d6fc5ed495740b8d3ab32fe985`). A verified staged manifest
  exists at `public/downloads/android-release.json` and points to that URL.
- The website has **not** been deployed with this change, and the Asset Links file is not live on
  Production. The Production download CTA therefore is not live yet: it appears only after the
  website PR is merged and deployed, with
  `ANDROID_DOWNLOAD_ALLOWED_ORIGINS=https://github.com` configured in the deployment environment.

### Release states (keep these separate)

- **Staged:** signed APK + `public/downloads/android-release.json` exist locally. Done.
- **Published:** the `android-v1` GitHub Release exists with the verified APK asset at
  https://github.com/rickbarat047/job-pilot/releases/tag/android-v1. Done; tag targets source commit
  `11c1458`, asset size 1,130,486 bytes and SHA-256 independently re-downloaded and verified.
- **Deployed:** the website serving the release manifest and Asset Links is live on Production.
  Not done and not authorized.
- **TWA verified:** full-screen TWA mode confirmed against the live Asset Links. Not done; the
  emulator only verified launch, home rendering and Back in Custom Tabs.

The owner has confirmed a secure backup of the permanent keystore exists outside the repository.

Accurate minSdk note: the existing page previously said "Android 8.0 or later". The actual build
uses minSdk 24, which is Android 7.0 (Nougat). The page now derives the label from the manifest.

## Exact steps to finish a release

1. **Provide signing material (owner only).** Set these environment variables from a secret store:
   - `ANDROID_RELEASE_KEYSTORE` – absolute path to the owner-controlled release `.jks`/keystore.
   - `ANDROID_RELEASE_STORE_PASSWORD`
   - `ANDROID_RELEASE_KEY_ALIAS`
   - `ANDROID_RELEASE_KEY_PASSWORD`
   - Do not generate a replacement key or commit any keystore. Never print the values.
2. **Record the signing fingerprint.** Supply the certificate SHA-256 from that exact keystore as
   `-SignerSha256` to the build and Asset Links scripts.
3. **Build and verify:**
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/android/build-release.ps1 -SignerSha256 <64-hex-fingerprint>
   ```
   This runs `gradlew assembleRelease`, verifies package/version/SDK levels with `aapt`, verifies
   the signature and fingerprint with `apksigner`, and writes a checksummed manifest plus APK to
   `artifacts/android/`. It fails closed on debug signatures or a fingerprint mismatch.
4. **Publish Digital Asset Links (required for TWA browser switching / auto verification).**
   The host `jobpilot-ai-sand.vercel.app` must serve
   `https://jobpilot-ai-sand.vercel.app/.well-known/assetlinks.json` containing the release
   fingerprint:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/android/generate-assetlinks.ps1 -SignerSha256 <fingerprint> -Apply
   ```
   Commit that generated file with the release commit; it is public metadata, not a secret.
5. **Choose distribution.** GitHub Releases is preferred for a stable, versioned URL. Preview the
   plan first:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/android/publish-release.ps1
   ```
   Once the APK is signed and verified and the owner's keystore backup is confirmed, stage locally
   and publish with the authenticated GitHub CLI:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/android/publish-release.ps1 -Stage -Publish
   ```
   The stable URL is `https://github.com/rickbarat047/job-pilot/releases/download/android-v<code>/jobpilot-android-<code>.apk`.
   The website allowlist must include `https://github.com` via
   `ANDROID_DOWNLOAD_ALLOWED_ORIGINS`. Hosting the APK in `public/downloads/` remains supported as
   a local fallback, but GitHub Releases is preferred for version history and stable links.
6. **Deploy the website separately.** Staging or publishing does not deploy. The website manifest
   is validated by `src/lib/android-release.ts`; when the release has an allowlisted external
   `downloadUrl`, no local APK checksum is required for the production website. The local
   `public/downloads/` APK checksum fallback remains for self-hosted/local use. A normal `main`
   deployment publishes the updated download page.
7. **Verify on a device/emulator.** Install the release APK, launch it, confirm it opens the
   production origin, exercise login/navigation and Android back behavior, and test offline
   handling. Record the device and result.

## Security rules

- External download URLs are accepted only when HTTPS, on an allowlisted origin, and ending in the
  exact manifest file name.
- The website never accepts a package id, fingerprint or checksum supplied by a client.
- Debug-signed APKs are rejected; the release signing fingerprint is pinned.
- No local API keys, auth tokens or user data are embedded in the APK. It is a TWA pointed at the
  production website.
