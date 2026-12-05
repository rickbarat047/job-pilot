#requires -Version 5.1
<#
.SYNOPSIS
Generates the Digital Asset Links file for the JobPilot Android TWA.

.DESCRIPTION
Requires the owner-confirmed SHA-256 fingerprint of the release signing
certificate. By default the JSON is printed only; pass -Apply to write
public/.well-known/assetlinks.json. This script does not deploy anything.
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^[a-fA-F0-9]{64}$')]
  [string]$SignerSha256,

  [string]$PackageId = "ai.jobpilot.android",
  [string]$Origin = "https://jobpilot-ai-sand.vercel.app",

  [switch]$Apply
)

$ErrorActionPreference = "Stop"

$assetlinks = @(
  [ordered]@{
    relation = @("delegate_permission/common.handle_all_urls")
    target = [ordered]@{
      namespace = "android_app"
      package_name = $PackageId
      sha256_cert_fingerprints = @($SignerSha256.ToUpperInvariant())
    }
  }
)

$json = $assetlinks | ConvertTo-Json -Depth 6
$destination = Join-Path $PSScriptRoot "..\..\public\.well-known\assetlinks.json"

if ($Apply) {
  $parent = Split-Path -Parent $destination
  New-Item -ItemType Directory -Force -Path $parent | Out-Null
  $json | Set-Content -LiteralPath $destination -Encoding utf8
  Write-Host "Wrote $destination for $Origin using the supplied fingerprint."
} else {
  Write-Host "Preview only (pass -Apply to write $destination):"
  Write-Host $json
}
