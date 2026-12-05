<#
.SYNOPSIS
    Verifies the Vercel Production deployment state for the JobPilot AI project.

.DESCRIPTION
    Read-only verification of the permanent production deployment:

      1. Vercel project configuration and expected Production Branch.
      2. Latest Vercel Production deployment (state, target, source branch, commit SHA).
      3. Latest GitHub main commit SHA.
      4. Production deployment SHA versus latest GitHub main SHA.
      5. Production domain HTTP response.
      6. /api/health response and component status.

    Each check is reported as PASS, FAIL or WARNING.

    The worker is currently offline; it is reported as a WARNING by default and as a
    failure when -FailOnWorkerOffline is supplied.

    This script never creates, promotes or changes a deployment and never prints,
    decrypts or exposes environment variable values, Vercel tokens, OIDC credentials
    or .env.local contents.

.PARAMETER ProjectId
    Vercel project ID. Default: prj_nhErrUS93xjGhlodcerBgbe3COlU.

.PARAMETER ExpectedBranch
    Expected Vercel Production Branch. Default: main.

.PARAMETER ProdDomain
    Production domain (without trailing slash). Default: https://jobpilot-ai-sand.vercel.app

.PARAMETER GitHubRepo
    GitHub repository "owner/name" used for the latest main SHA lookup.
    Default: rickbarat047/job-pilot

.PARAMETER FailOnWorkerOffline
    Treat the worker-offline health WARNING as a failure.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts/deployment/verify-deployment.ps1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts/deployment/verify-deployment.ps1 -FailOnWorkerOffline
#>

[CmdletBinding()]
param(
    [string]$ProjectId = 'prj_nhErrUS93xjGhlodcerBgbe3COlU',
    [string]$ExpectedBranch = 'main',
    [string]$ProdDomain = 'https://jobpilot-ai-sand.vercel.app',
    [string]$GitHubRepo = 'rickbarat047/job-pilot',
    [switch]$FailOnWorkerOffline
)

$ErrorActionPreference = 'Stop'

$script:Results = New-Object System.Collections.Generic.List[object]

function Write-Check {
    param(
        [Parameter(Mandatory = $true)]
        [ValidateSet('PASS', 'FAIL', 'WARNING')]
        [string]$Status,
        [Parameter(Mandatory = $true)]
        [string]$Name,
        [string]$Detail = ''
    )
    $script:Results.Add([pscustomobject]@{
        Check  = $Name
        Status = $Status
        Detail = $Detail
    })
    $prefix = if ($Status -eq 'PASS') { '[PASS]' } elseif ($Status -eq 'FAIL') { '[FAIL]' } else { '[WARNING]' }
    Write-Output ("{0} {1} - {2}" -f $prefix, $Name, $Detail)
}

# Check 1: Vercel authentication
$whoamiOutput = (& npx.cmd vercel whoami 2>&1 | Out-String)
$whoamiExitCode = $LASTEXITCODE
if ($whoamiExitCode -eq 0 -and $whoamiOutput.Trim() -ne '') {
    Write-Check -Name 'Vercel Authentication' -Status 'PASS' -Detail ('Vercel authentication OK (whoami exit {0})' -f $whoamiExitCode)
} else {
    Write-Check -Name 'Vercel Authentication' -Status 'FAIL' -Detail ('Vercel authentication missing or expired (vercel whoami exit {0}); run: npx.cmd vercel login' -f $whoamiExitCode)
}

# Check 2: Expected Vercel Production Branch
$inspectOutput = (& npx.cmd vercel project inspect $ProjectId --json 2>&1 | Out-String)
$inspectExitCode = $LASTEXITCODE
$productionBranch = $null
if ($inspectExitCode -eq 0) {
    try {
        $inspectJson = $inspectOutput | ConvertFrom-Json
        if ($null -ne $inspectJson -and $null -ne $inspectJson.repository) {
            $productionBranch = [string]$inspectJson.repository.productionBranch
        }
    } catch {
        Write-Check -Name 'Vercel Production Branch' -Status 'FAIL' -Detail ('Malformed vercel project inspect JSON (exit {0}): {1}' -f $inspectExitCode, $_.Exception.Message)
    }
}

if ($null -ne $productionBranch) {
    if ($productionBranch -eq $ExpectedBranch) {
        Write-Check -Name 'Vercel Production Branch' -Status 'PASS' -Detail ("Vercel Production Branch is '{0}'" -f $productionBranch)
    } else {
        Write-Check -Name 'Vercel Production Branch' -Status 'FAIL' -Detail ("Expected Vercel Production Branch '{0}' but project reports '{1}'" -f $ExpectedBranch, $productionBranch)
    }
} else {
    Write-Check -Name 'Vercel Production Branch' -Status 'FAIL' -Detail ('Unable to determine Vercel Production Branch (vercel project inspect exit {0})' -f $inspectExitCode)
}

# Check 3-5: Latest Vercel Production deployment
$deployments = @()
$listOutput = (& npx.cmd vercel list --environment production --json 2>&1 | Out-String)
$listExitCode = $LASTEXITCODE
if ($listExitCode -eq 0) {
    try {
        $listJson = $listOutput | ConvertFrom-Json
        if ($null -ne $listJson -and $null -ne $listJson.deployments) {
            $deployments = @($listJson.deployments)
        }
    } catch {
        Write-Check -Name 'Vercel Production Deployment' -Status 'FAIL' -Detail ('Malformed vercel list JSON (exit {0}): {1}' -f $listExitCode, $_.Exception.Message)
    }
}

$latestDeployment = $null
if ($listExitCode -eq 0 -and $deployments.Count -gt 0) {
    $sortedDeployments = @($deployments | Sort-Object -Property createdAt -Descending)
    $latestDeployment = $sortedDeployments[0]
}

if ($listExitCode -ne 0) {
    Write-Check -Name 'Vercel Production Deployment' -Status 'FAIL' -Detail ('vercel list failed with exit code {0}' -f $listExitCode)
} elseif ($null -eq $latestDeployment) {
    Write-Check -Name 'Vercel Production Deployment' -Status 'FAIL' -Detail 'No production deployments found'
} else {
    $latestDeploymentId = [string]$latestDeployment.id
    $deploymentState = [string]$latestDeployment.state
    $deploymentTarget = [string]$latestDeployment.target
    $commitRef = [string]$latestDeployment.meta.githubCommitRef
    $commitSha = [string]$latestDeployment.meta.githubCommitSha

    if ($deploymentState -eq 'READY') {
        Write-Check -Name 'Vercel Production Deployment' -Status 'PASS' -Detail ("Latest production deployment {0} state READY" -f $latestDeploymentId)
    } else {
        Write-Check -Name 'Vercel Production Deployment' -Status 'FAIL' -Detail ("Latest production deployment {0} state '{1}'" -f $latestDeploymentId, $deploymentState)
    }

    if ($deploymentTarget -eq 'production') {
        Write-Check -Name 'Vercel Production Deployment Target' -Status 'PASS' -Detail ("Deployment {0} targets production" -f $latestDeploymentId)
    } else {
        Write-Check -Name 'Vercel Production Deployment Target' -Status 'FAIL' -Detail ("Deployment {0} target '{1}'" -f $latestDeploymentId, $deploymentTarget)
    }

    if ($commitRef -eq $ExpectedBranch -and $commitSha.Trim() -ne '') {
        Write-Check -Name 'Deployment Source Branch and Commit SHA' -Status 'PASS' -Detail ("Source branch '{0}' commit SHA '{1}'" -f $commitRef, $commitSha.Trim())
    } else {
        Write-Check -Name 'Deployment Source Branch and Commit SHA' -Status 'FAIL' -Detail ("Source branch '{0}' commit SHA '{1}'" -f $commitRef, $commitSha)
    }
}

# Check 6: Production SHA versus latest GitHub main SHA
$latestMainSha = $null
$gitLsRemoteOutput = (& git ls-remote https://github.com/$GitHubRepo.git refs/heads/main 2>&1)
if ($LASTEXITCODE -eq 0) {
    foreach ($line in @($gitLsRemoteOutput)) {
        if ($line -match '^[0-9a-f]{7,40}') {
            $latestMainSha = ([string]$line).Split("`t")[0].Trim()
            break
        }
    }
}

if ($null -eq $latestMainSha) {
    Write-Check -Name 'Production SHA Match' -Status 'FAIL' -Detail ('Unable to resolve latest GitHub main SHA for {0} (git ls-remote exit {1})' -f $GitHubRepo, $LASTEXITCODE)
} elseif ($commitSha.Trim() -ne $latestMainSha) {
    Write-Check -Name 'Production SHA Match' -Status 'FAIL' -Detail ("Production deployment SHA '{0}' does not match latest GitHub main SHA '{1}'" -f $commitSha.Trim(), $latestMainSha)
} else {
    Write-Check -Name 'Production SHA Match' -Status 'PASS' -Detail ("Production deployment SHA '{0}' matches latest GitHub main SHA '{1}'" -f $commitSha.Trim(), $latestMainSha)
}

# Check 7: Production domain HTTP response
$baseDomain = $ProdDomain.Trim().TrimEnd('/')
$healthUrl = "{0}/api/health" -f $baseDomain
$rootResponse = $null
try {
    $rootResponse = Invoke-WebRequest -Uri $baseDomain -UseBasicParsing -TimeoutSec 30 -ErrorAction Stop
} catch {
    $rootResponse = $null
}

$rootStatusCode = -1
$rootStatusOk = $false
if ($null -ne $rootResponse) {
    $rootStatusCode = [int]$rootResponse.StatusCode
    $rootStatusOk = (($rootStatusCode -ge 200) -and ($rootStatusCode -le 299))
}

if ($rootStatusOk) {
    Write-Check -Name 'Production Domain HTTP Response' -Status 'PASS' -Detail ("GET {0} -> HTTP {1}" -f $baseDomain, $rootStatusCode)
} else {
    Write-Check -Name 'Production Domain HTTP Response' -Status 'FAIL' -Detail ("GET {0} -> HTTP {1}" -f $baseDomain, $(if ($null -ne $rootResponse) { [int]$rootResponse.StatusCode } else { 'no response' }))
}

# Check 8: /api/health component status
$healthResponse = $null
$health = $null
$healthStatusCode = -1
try {
    $healthResponse = Invoke-WebRequest -Uri $healthUrl -UseBasicParsing -TimeoutSec 30 -ErrorAction Stop
    $healthStatusCode = [int]$healthResponse.StatusCode
} catch {
    $healthResponse = $null
}

if ($null -ne $healthResponse -and $healthStatusCode -eq 200) {
    try {
        $health = $healthResponse.Content | ConvertFrom-Json
    } catch {
        Write-Check -Name 'API Health' -Status 'FAIL' -Detail ('Malformed /api/health JSON: {0}' -f $_.Exception.Message)
    }
}

if ($null -eq $healthResponse -or $null -eq $health -or $healthStatusCode -ne 200) {
    if ($null -eq $healthResponse -or $healthStatusCode -ne 200) {
        Write-Check -Name 'API Health' -Status 'FAIL' -Detail ("GET {0} failed or returned HTTP {1}" -f $healthUrl, $(if ($null -ne $healthResponse) { [int]$healthResponse.StatusCode } else { 'no response' }))
    }
} elseif ($null -ne $health) {
    $workerState = [string]$health.worker
    $badComponents = @()
    foreach ($componentKey in @('frontend', 'database', 'authentication', 'storage', 'ai', 'email')) {
        $componentValue = [string]$health.$componentKey
        if ($componentValue -ne 'ok' -and $componentValue -ne 'configured') {
            $badComponents += ("{0}={1}" -f $componentKey, $componentValue)
        }
    }

    if ($workerState -eq 'offline') {
        $componentStates = @($health.PSObject.Properties | ForEach-Object { "{0}={1}" -f $_.Name, $_.Value })
        $workerDetail = ("Worker offline; overall status '{0}'; component states: {1}" -f [string]$health.status, (($componentStates | Select-Object -First 20) -join ', '))
        if ($FailOnWorkerOffline) {
            Write-Check -Name 'API Health' -Status 'FAIL' -Detail ($workerDetail + ' (worker offline and -FailOnWorkerOffline was supplied)')
        } else {
            Write-Check -Name 'API Health' -Status 'WARNING' -Detail $workerDetail
        }
    } elseif ($badComponents.Count -gt 0) {
        Write-Check -Name 'API Health' -Status 'FAIL' -Detail ("Unhealthy components: {0}; overall status '{1}'" -f ($badComponents -join ', '), [string]$health.status)
    } else {
        Write-Check -Name 'API Health' -Status 'PASS' -Detail ("Overall status '{0}'; worker '{1}'" -f [string]$health.status, $workerState)
    }
}

# Summary and exit code
$passCount = @($script:Results | Where-Object { $_.Status -eq 'PASS' }).Count
$failCount = @($script:Results | Where-Object { $_.Status -eq 'FAIL' }).Count
$warningCount = @($script:Results | Where-Object { $_.Status -eq 'WARNING' }).Count
Write-Output ""
Write-Output ("VERIFICATION SUMMARY: checks={0} pass={1} fail={2} warning={3}" -f $script:Results.Count, $passCount, $failCount, $warningCount)
if ($failCount -gt 0) {
    exit 1
}
exit 0
