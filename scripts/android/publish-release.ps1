#requires -Version 5.1
<#
.SYNOPSIS
Stages a verified Android release and optionally publishes it to GitHub Releases.

.DESCRIPTION
Reads the manifest produced by build-release.ps1, re-verifies the APK checksum,
and prepares a stable GitHub Releases download URL. By default this is a dry run:
no files are copied, no release is created and no network request is made. Pass
-Stage to copy the APK and manifest into public/downloads, and -Publish to use
the authenticated GitHub CLI for release creation/asset upload.

Publishing and deployment are separate operations: this script never triggers a
Vercel deployment.
#>
[CmdletBinding()]
param(
  [string]$ArtifactDir = "",
  [string]$DownloadsDir = "",
  [string]$RepoSlug = "rickbarat047/job-pilot",
  [switch]$Stage,
  [switch]$Publish
)

$ErrorActionPreference = "Stop"

# Resolve repository-relative defaults in the body for Windows PowerShell 5.1.
if ([string]::IsNullOrWhiteSpace($ArtifactDir)) { $ArtifactDir = Join-Path $PSScriptRoot "..\..\artifacts\android" }
if ([string]::IsNullOrWhiteSpace($DownloadsDir)) { $DownloadsDir = Join-Path $PSScriptRoot "..\..\public\downloads" }

if (-not (Test-Path -LiteralPath $ArtifactDir -PathType Container)) {
  throw "No artifact directory found at $ArtifactDir. Run scripts/android/build-release.ps1 first."
}
$artifactRoot = (Resolve-Path -LiteralPath $ArtifactDir -ErrorAction Stop).Path
$manifestPath = Join-Path $artifactRoot "android-release.json"
if (-not (Test-Path -LiteralPath $manifestPath)) {
  throw "No release manifest found. Run scripts/android/build-release.ps1 first."
}
$release = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
if ($release.status -ne "ready" -or $release.packageId -ne "ai.jobpilot.android") {
  throw "Release manifest is not a ready JobPilot Android build."
}
if ($release.fileName -notmatch '^jobpilot-android-[1-9]\d*\.apk$') {
  throw "Release manifest has an unexpected APK filename."
}
$apkPath = Join-Path $artifactRoot $release.fileName
if (-not (Test-Path -LiteralPath $apkPath)) { throw "APK named by the manifest is missing." }
$hash = (Get-FileHash -LiteralPath $apkPath -Algorithm SHA256).Hash.ToLowerInvariant()
if ($hash -ne $release.sha256.ToLowerInvariant()) {
  throw "APK checksum does not match the release manifest. Refusing to stage or publish."
}
if ((Get-Item -LiteralPath $apkPath).Length -ne [long]$release.sizeBytes) {
  throw "APK size does not match the release manifest."
}

$tag = "android-v$($release.versionCode)"
$downloadUrl = "https://github.com/$RepoSlug/releases/download/$tag/$($release.fileName)"

Write-Host "Verified release: $($release.versionName) (build $($release.versionCode))"
Write-Host "Asset Links signer SHA-256: $($release.signerSha256)"
Write-Host "Stable download URL: $downloadUrl"

if (-not $Stage -and -not $Publish) {
  Write-Host "Dry run only. Pass -Stage to write public/downloads and -Publish to create the GitHub release."
  return
}

$gh = Get-Command gh -ErrorAction SilentlyContinue
if ($null -eq $gh) { throw "GitHub CLI (gh) is required for staging or publishing." }

if ($Publish) {
  $auth = & gh auth status 2>&1
  if ($LASTEXITCODE -ne 0) { throw "GitHub CLI is not authenticated. Run 'gh auth login' first." }

  $existing = & gh release view $tag --repo $RepoSlug --json tagName 2>&1
  if ($LASTEXITCODE -ne 0) {
    & gh release create $tag $apkPath --repo $RepoSlug --title "JobPilot Android $($release.versionName)" --notes "Release-signed TWA APK. Verify signer SHA-256: $($release.signerSha256)"
    if ($LASTEXITCODE -ne 0) { throw "gh release create failed." }
  } else {
    # Never overwrite an existing release asset. Download and compare it first;
    # only upload when the asset is absent, and stop on any checksum mismatch.
    $assetsJson = & gh release view $tag --repo $RepoSlug --json assets 2>&1
    if ($LASTEXITCODE -ne 0) { throw "Could not read assets for existing release $tag." }
    $assets = ($assetsJson | Out-String | ConvertFrom-Json).assets
    $asset = @($assets) | Where-Object { $_.name -eq $release.fileName } | Select-Object -First 1
    if ($null -eq $asset) {
      & gh release upload $tag $apkPath --repo $RepoSlug
      if ($LASTEXITCODE -ne 0) { throw "gh release upload failed." }
    } else {
      $verifyDir = Join-Path ([IO.Path]::GetTempPath()) ("jp-release-verify-" + [guid]::NewGuid().ToString("N"))
      New-Item -ItemType Directory -Force -Path $verifyDir | Out-Null
      try {
        & gh release download $tag --repo $RepoSlug --pattern $release.fileName --dir $verifyDir --clobber
        if ($LASTEXITCODE -ne 0) { throw "Could not download existing release asset for verification." }
        $downloaded = Join-Path $verifyDir $release.fileName
        $downloadedHash = (Get-FileHash -LiteralPath $downloaded -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($downloadedHash -ne $hash) {
          throw "Existing release asset checksum does not match the verified APK. Refusing to overwrite or publish."
        }
        Write-Host "Existing release asset verified by SHA-256; no upload performed."
      } finally {
        Remove-Item -LiteralPath $verifyDir -Recurse -Force -ErrorAction SilentlyContinue
      }
    }
  }
}

if ($Stage) {
  New-Item -ItemType Directory -Force -Path $DownloadsDir | Out-Null
  Copy-Item -LiteralPath $apkPath -Destination (Join-Path $DownloadsDir $release.fileName) -Force
  $staged = [ordered]@{
    status = "ready"
    packageId = "ai.jobpilot.android"
    fileName = $release.fileName
    versionName = $release.versionName
    versionCode = [int]$release.versionCode
    minSdk = [int]$release.minSdk
    targetSdk = [int]$release.targetSdk
    sizeBytes = [long]$release.sizeBytes
    sha256 = $release.sha256.ToLowerInvariant()
    signerSha256 = $release.signerSha256.ToLowerInvariant()
    createdAtUtc = $release.createdAtUtc
    downloadUrl = $downloadUrl
  }
  $staged | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $DownloadsDir "android-release.json") -Encoding utf8
  Write-Host "Staged verified manifest and APK in $DownloadsDir (deployment is a separate step)."
}
