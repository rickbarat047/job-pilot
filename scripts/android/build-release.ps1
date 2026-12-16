#requires -Version 5.1
<#
.SYNOPSIS
Builds and verifies the release-signed JobPilot Android TWA APK.

.DESCRIPTION
Requires owner-supplied signing credentials in environment variables. No
credentials, keystore contents or environment values are printed. The APK and
its verified manifest are written only to a local artifacts directory; this
script does not stage, publish or deploy anything.

.PARAMETER SignerSha256
Expected SHA-256 fingerprint of the release signing certificate. Required so a
mismatched or debug-signed APK can never be accepted.

.PARAMETER AndroidDir
Path to the Android TWA project (default: <repo>/android).

.PARAMETER OutputDir
Directory for the verified APK and manifest (default: <repo>/artifacts/android).
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^[a-fA-F0-9]{64}$')]
  [string]$SignerSha256,

  [string]$AndroidDir = "",
  [string]$OutputDir = ""
)

# Native Android tools write harmless warnings to stderr. Windows PowerShell
# 5.1 turns those into terminating errors under "Stop", so use "Continue" and
# check $LASTEXITCODE explicitly after each native command instead.
$ErrorActionPreference = "Continue"

# Windows PowerShell 5.1 evaluates parameter defaults before $PSScriptRoot is
# populated, so resolve repository-relative defaults in the script body.
if ([string]::IsNullOrWhiteSpace($AndroidDir)) { $AndroidDir = Join-Path $PSScriptRoot "..\..\android" }
if ([string]::IsNullOrWhiteSpace($OutputDir)) { $OutputDir = Join-Path $PSScriptRoot "..\..\artifacts\android" }

$requiredEnv = @(
  "ANDROID_RELEASE_KEYSTORE",
  "ANDROID_RELEASE_STORE_PASSWORD",
  "ANDROID_RELEASE_KEY_ALIAS",
  "ANDROID_RELEASE_KEY_PASSWORD"
)
$missingEnv = $requiredEnv | Where-Object { [string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($_)) }
if ($missingEnv.Count -gt 0) {
  throw "Missing release signing environment variables (names only): $($missingEnv -join ', '). Set them from a secret store before building; values are never printed."
}

$androidRoot = (Resolve-Path -LiteralPath $AndroidDir -ErrorAction Stop).Path
$sdkRoot = $env:ANDROID_HOME
if ([string]::IsNullOrWhiteSpace($sdkRoot)) { $sdkRoot = $env:ANDROID_SDK_ROOT }
if ([string]::IsNullOrWhiteSpace($sdkRoot)) { $sdkRoot = Join-Path $env:LOCALAPPDATA "Android\Sdk" }
if (-not (Test-Path -LiteralPath (Join-Path $sdkRoot "platforms"))) {
  throw "Android SDK not found at the configured SDK root. Set ANDROID_HOME to a valid SDK installation."
}
$env:ANDROID_HOME = $sdkRoot
$env:ANDROID_SDK_ROOT = $sdkRoot

if ([string]::IsNullOrWhiteSpace($env:JAVA_HOME)) {
  $studioJbr = Join-Path ${env:ProgramFiles} "Android\Android Studio\jbr"
  if (Test-Path -LiteralPath (Join-Path $studioJbr "bin\java.exe")) {
    $env:JAVA_HOME = $studioJbr
  } else {
    throw "JAVA_HOME is not set and Android Studio JBR was not found. Set JAVA_HOME to a JDK 17+ installation."
  }
}

$buildToolsRoot = Join-Path $sdkRoot "build-tools"
$buildTools = Get-ChildItem -LiteralPath $buildToolsRoot -Directory -ErrorAction Stop |
  Sort-Object { [version]($_.Name -replace '[^0-9.].*$', '') } -Descending |
  Select-Object -First 1
if ($null -eq $buildTools) { throw "No Android build-tools installation found under $buildToolsRoot." }
$apksigner = Join-Path $buildTools.FullName "apksigner.bat"
$aapt = Join-Path $buildTools.FullName "aapt.exe"
if (-not (Test-Path -LiteralPath $apksigner)) { throw "apksigner not found at expected build-tools path." }
if (-not (Test-Path -LiteralPath $aapt)) { throw "aapt not found at expected build-tools path." }

Write-Host "Building release-signed APK (signing inputs supplied via environment)..."
Push-Location -LiteralPath $androidRoot
try {
  & ".\gradlew.bat" assembleRelease --no-daemon
  if ($LASTEXITCODE -ne 0) { throw "gradlew assembleRelease failed with exit code $LASTEXITCODE." }
} finally {
  Pop-Location
}

$releaseOutputDir = Join-Path $androidRoot "app\build\outputs\apk\release"
$builtApk = Join-Path $releaseOutputDir "app-release.apk"
if (-not (Test-Path -LiteralPath $builtApk)) {
  if (Test-Path -LiteralPath (Join-Path $releaseOutputDir "app-release-unsigned.apk")) {
    throw "Gradle produced an unsigned APK. Release signing environment variables were not applied; no release artifact was created."
  }
  throw "Expected release APK was not produced in the release output directory."
}

$badging = & $aapt dump badging $builtApk 2>&1
if ($LASTEXITCODE -ne 0) { throw "aapt dump badging failed for the release APK." }
$badgingText = $badging -join "`n"
$packageMatch = [regex]::Match($badgingText, "package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'")
if (-not $packageMatch.Success) { throw "Could not read package metadata from the release APK." }
$minSdkMatch = [regex]::Match($badgingText, "sdkVersion:'(\d+)'")
$targetSdkMatch = [regex]::Match($badgingText, "targetSdkVersion:'(\d+)'")
if (-not $minSdkMatch.Success -or -not $targetSdkMatch.Success) {
  throw "Could not read SDK levels from the release APK."
}
if ($packageMatch.Groups[1].Value -ne "ai.jobpilot.android") { throw "Release APK has an unexpected application id." }

$signerOutput = & $apksigner verify --print-certs $builtApk 2>&1
if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed: the APK is not release-signed." }
$signerText = $signerOutput -join "`n"
if ($signerText -match "CN=Android Debug") { throw "Refusing to publish a debug-signed APK." }
$signerMatch = [regex]::Match($signerText, "SHA-256 digest: ([a-fA-F0-9]{64})")
if (-not $signerMatch.Success) { throw "Could not read the signing certificate fingerprint from the release APK." }
if ($signerMatch.Groups[1].Value -ne $SignerSha256) {
  throw "Signing certificate fingerprint does not match the expected value. Update Asset Links and the release manifest only after owner confirmation."
}

New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null
$versionCode = [int]$packageMatch.Groups[2].Value
$versionName = $packageMatch.Groups[3].Value
$artifactName = "jobpilot-android-$versionCode.apk"
$artifactPath = Join-Path $OutputDir $artifactName
Copy-Item -LiteralPath $builtApk -Destination $artifactPath -Force
$hash = (Get-FileHash -LiteralPath $artifactPath -Algorithm SHA256).Hash.ToLowerInvariant()

$manifest = [ordered]@{
  status = "ready"
  packageId = "ai.jobpilot.android"
  fileName = $artifactName
  versionName = $versionName
  versionCode = $versionCode
  minSdk = [int]$minSdkMatch.Groups[1].Value
  targetSdk = [int]$targetSdkMatch.Groups[1].Value
  sizeBytes = (Get-Item -LiteralPath $artifactPath).Length
  sha256 = $hash
  signerSha256 = $SignerSha256.ToLowerInvariant()
  createdAtUtc = [DateTime]::UtcNow.ToString("o")
}
$manifestPath = Join-Path $OutputDir "android-release.json"
$manifest | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $manifestPath -Encoding utf8

Write-Host "Verified release APK: $artifactPath"
Write-Host "Version: $versionName (build $versionCode), minSdk $($manifest.minSdk), targetSdk $($manifest.targetSdk)"
Write-Host "Signing certificate SHA-256: $($manifest.signerSha256)"
Write-Host "APK SHA-256: $hash"
Write-Host "Local manifest (not staged or published): $manifestPath"
