[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string] $ApkPath,

    [Parameter(Mandatory = $true)]
    [string] $ExpectedPackageId,

    [Parameter(Mandatory = $true)]
    [string] $ExpectedSignerSha256,

    [string] $WebRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path,

    [string] $AndroidBuildToolsPath
)

$ErrorActionPreference = "Stop"
$websitePackageId = "ai.jobpilot.android"

if ($ExpectedPackageId -ne $websitePackageId) {
    throw "ExpectedPackageId must match the package ID accepted by the website download page ($websitePackageId). Update both explicitly when the final package ID is approved."
}

$resolvedApk = (Resolve-Path -LiteralPath $ApkPath).Path
if ([System.IO.Path]::GetExtension($resolvedApk) -ne ".apk") {
    throw "The release input must be a signed APK file."
}

if ([string]::IsNullOrWhiteSpace($AndroidBuildToolsPath)) {
    $sdkRoot = $env:ANDROID_SDK_ROOT
    if ([string]::IsNullOrWhiteSpace($sdkRoot)) { $sdkRoot = $env:ANDROID_HOME }
    if ([string]::IsNullOrWhiteSpace($sdkRoot)) {
        $sdkRoot = Join-Path $env:LOCALAPPDATA "Android\Sdk"
    }
    $buildToolsRoot = Join-Path $sdkRoot "build-tools"
    $buildTools = Get-ChildItem -LiteralPath $buildToolsRoot -Directory -ErrorAction Stop |
        Sort-Object { try { [version]$_.Name } catch { [version]"0.0" } } -Descending |
        Select-Object -First 1
    if (-not $buildTools) { throw "Android SDK build-tools were not found. Set ANDROID_SDK_ROOT or pass AndroidBuildToolsPath." }
    $AndroidBuildToolsPath = $buildTools.FullName
}

$aapt = Join-Path $AndroidBuildToolsPath "aapt.exe"
$apksigner = Join-Path $AndroidBuildToolsPath "apksigner.bat"
if (-not (Test-Path -LiteralPath $aapt -PathType Leaf) -or -not (Test-Path -LiteralPath $apksigner -PathType Leaf)) {
    throw "The selected Android build-tools folder must contain aapt.exe and apksigner.bat."
}

if ([string]::IsNullOrWhiteSpace($env:JAVA_HOME) -and -not (Get-Command java.exe -ErrorAction SilentlyContinue)) {
    $studioJdkCandidates = @(
        $env:STUDIO_JDK,
        (Join-Path $env:ProgramFiles "Android\Android Studio\jbr"),
        (Join-Path $env:LOCALAPPDATA "Programs\Android Studio\jbr")
    ) | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
    $studioJdk = $studioJdkCandidates | Where-Object { Test-Path -LiteralPath (Join-Path $_ "bin\java.exe") } | Select-Object -First 1
    if ($studioJdk) { $env:JAVA_HOME = $studioJdk }
}

$badging = (& $aapt dump badging $resolvedApk 2>&1 | Out-String)
if ($LASTEXITCODE -ne 0) { throw "Android SDK could not read the APK package metadata." }
$packageLine = [regex]::Match($badging, "(?m)^package:\s+name='([^']+)'\s+versionCode='(\d+)'\s+versionName='([^']*)'")
if (-not $packageLine.Success) { throw "The APK is missing valid package and version metadata." }
$packageId = $packageLine.Groups[1].Value
$versionCode = [int]$packageLine.Groups[2].Value
$versionName = $packageLine.Groups[3].Value
if ($packageId -ne $ExpectedPackageId) { throw "APK package ID does not match ExpectedPackageId." }
if ($versionCode -lt 1 -or $versionName -notmatch '^[A-Za-z0-9][A-Za-z0-9.+-]*$') {
    throw "APK version metadata is not valid for a public release."
}

$signatureOutput = (& $apksigner verify --print-certs $resolvedApk 2>&1 | Out-String)
if ($LASTEXITCODE -ne 0) { throw "Android SDK signature verification failed; the APK was not staged." }
if ($signatureOutput -match "CN=Android Debug") { throw "Debug-signed APKs cannot be staged for website distribution." }
$signerLine = [regex]::Match($signatureOutput, "(?im)certificate SHA-256 digest:\s*([0-9a-f:]{64,95})")
if (-not $signerLine.Success) { throw "The APK signer certificate fingerprint could not be read." }
$actualSigner = ($signerLine.Groups[1].Value -replace ":", "").ToLowerInvariant()
$expectedSigner = ($ExpectedSignerSha256 -replace ":", "").ToLowerInvariant()
if ($expectedSigner -notmatch '^[0-9a-f]{64}$' -or $actualSigner -ne $expectedSigner) {
    throw "APK signer fingerprint does not match the owner-pinned signing certificate."
}

$sdkLine = [regex]::Match($badging, "(?m)^sdkVersion:'(\d+)'")
$targetSdkLine = [regex]::Match($badging, "(?m)^targetSdkVersion:'(\d+)'")
if (-not $sdkLine.Success -or -not $targetSdkLine.Success) { throw "The APK is missing minimum or target SDK metadata." }

$resolvedWebRoot = (Resolve-Path -LiteralPath $WebRoot).Path
if (-not (Test-Path -LiteralPath (Join-Path $resolvedWebRoot "package.json") -PathType Leaf) -or
    -not (Test-Path -LiteralPath (Join-Path $resolvedWebRoot "src\app") -PathType Container)) {
    throw "WebRoot must be the JobPilot Next.js source repository."
}

$downloadsDirectory = Join-Path $resolvedWebRoot "public\downloads"
New-Item -ItemType Directory -Path $downloadsDirectory -Force | Out-Null
$manifestPath = Join-Path $downloadsDirectory "android-release.json"
if (Test-Path -LiteralPath $manifestPath -PathType Leaf) {
    try {
        $currentRelease = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json -ErrorAction Stop
    }
    catch {
        throw "The current Android release manifest is invalid. Repair it before staging another release."
    }

    $currentVersionText = [string]$currentRelease.versionCode
    if ($currentRelease.packageId -ne $websitePackageId -or $currentVersionText -notmatch '^[1-9]\d*$') {
        throw "The current Android release manifest has invalid package or version metadata. Repair it before staging another release."
    }
    if ($versionCode -le [int]$currentVersionText) {
        throw "APK versionCode must be greater than the currently staged website release."
    }
}

$fileName = "jobpilot-android-$versionCode.apk"
$destinationApk = Join-Path $downloadsDirectory $fileName
if (Test-Path -LiteralPath $destinationApk) { throw "This versioned APK already exists; refusing to overwrite a published release file." }

$apkHash = (Get-FileHash -LiteralPath $resolvedApk -Algorithm SHA256).Hash.ToLowerInvariant()
$apkInfo = Get-Item -LiteralPath $resolvedApk
$manifest = [ordered]@{
    status = "ready"
    packageId = $packageId
    fileName = $fileName
    versionName = $versionName
    versionCode = $versionCode
    minSdk = [int]$sdkLine.Groups[1].Value
    targetSdk = [int]$targetSdkLine.Groups[1].Value
    sizeBytes = [long]$apkInfo.Length
    sha256 = $apkHash
    signerSha256 = $actualSigner
    createdAtUtc = (Get-Date).ToUniversalTime().ToString("o")
}

$temporaryApkPath = Join-Path $downloadsDirectory ($fileName + "." + [guid]::NewGuid().ToString("N") + ".tmp")
$temporaryManifestPath = Join-Path $downloadsDirectory ("android-release." + [guid]::NewGuid().ToString("N") + ".tmp")
$utf8NoBom = [System.Text.UTF8Encoding]::new($false)
try {
    Copy-Item -LiteralPath $resolvedApk -Destination $temporaryApkPath
    Move-Item -LiteralPath $temporaryApkPath -Destination $destinationApk
    [System.IO.File]::WriteAllText($temporaryManifestPath, ($manifest | ConvertTo-Json -Depth 3), $utf8NoBom)
    Move-Item -LiteralPath $temporaryManifestPath -Destination $manifestPath -Force
}
catch {
    if (Test-Path -LiteralPath $destinationApk) { Remove-Item -LiteralPath $destinationApk -Force }
    throw
}
finally {
    if (Test-Path -LiteralPath $temporaryApkPath) { Remove-Item -LiteralPath $temporaryApkPath -Force }
    if (Test-Path -LiteralPath $temporaryManifestPath) { Remove-Item -LiteralPath $temporaryManifestPath -Force }
}

Write-Output "Staged signed Android APK at /downloads/$fileName"
Write-Output "Updated public/downloads/android-release.json"
Write-Output "No deployment was performed. Review the diff and deploy through the normal website release process."
