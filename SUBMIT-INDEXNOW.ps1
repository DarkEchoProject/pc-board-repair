[CmdletBinding(DefaultParameterSetName = 'DryRun')]
param(
    [Parameter(ParameterSetName = 'DryRun')]
    [switch]$DryRun,
    [Parameter(ParameterSetName = 'Submit', Mandatory)]
    [switch]$Submit,
    [string]$HostName,
    [string]$KeyLocation
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'scripts\site-seo.ps1')

$Site = $SeoConfig.origin
$Key = $SeoConfig.indexNowKey
if ($Key -cnotmatch '^[a-zA-Z0-9-]{8,128}$') { throw 'Invalid IndexNow key format.' }
if (-not $PSBoundParameters.ContainsKey('HostName')) { $HostName = $CanonicalSite.Host }
if ($HostName -cne $CanonicalSite.Host) { throw 'IndexNow host must match the canonical hostname.' }
$expectedKeyLocation = "$Site/$Key.txt"
if (-not $PSBoundParameters.ContainsKey('KeyLocation')) { $KeyLocation = $expectedKeyLocation }
if ($KeyLocation -cne $expectedKeyLocation) {
    throw 'IndexNow keyLocation must be the canonical HTTPS URL of the root key file.'
}
$localKey = Get-Content -LiteralPath (Join-Path $PSScriptRoot "public\$Key.txt") -Raw -Encoding UTF8
if ($localKey.Trim() -cne $Key) { throw 'The local IndexNow key file does not match the configured key.' }

$IndexNowEndpoint = 'https://www.bing.com/indexnow'
$batchSize = 5000

function New-IndexNowPayload([string[]]$Urls) {
    @{
        host        = $HostName
        key         = $Key
        keyLocation = $KeyLocation
        urlList     = @($Urls)
    } | ConvertTo-Json -Depth 4 -Compress
}

if (-not $Submit) {
    $sitemap = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'public\sitemap.xml') -Raw -Encoding UTF8
    $urls = @(Read-CanonicalSitemap $sitemap)
    for ($start = 0; $start -lt $urls.Count; $start += $batchSize) {
        $end = [Math]::Min($start + $batchSize - 1, $urls.Count - 1)
        New-IndexNowPayload ($urls[$start..$end])
    }
    exit 0
}

function Get-LiveSitemapUrls {
    $stamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    $response = Invoke-WebRequest -UseBasicParsing -Uri "$Site/sitemap.xml?indexnow=$stamp" -Headers @{ 'Cache-Control' = 'no-cache' } -MaximumRedirection 0
    if ($response.StatusCode -ne 200) {
        throw "Could not read live sitemap. HTTP $($response.StatusCode)"
    }
    Read-CanonicalSitemap ([string]$response.Content)
}

function Test-IndexNowKey {
    $stamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    $verifyUrl = "${KeyLocation}?verify=$stamp"
    $response = Invoke-WebRequest -UseBasicParsing -Uri $verifyUrl -MaximumRedirection 0 -Headers @{ 'Cache-Control' = 'no-cache' }
    if ($response.StatusCode -ne 200) {
        throw "IndexNow key file is not publicly reachable. HTTP $($response.StatusCode)"
    }
    $liveKey = [string]$response.Content
    if ($liveKey.Trim() -ne $Key) {
        throw 'IndexNow key file is reachable, but its content does not match the configured key.'
    }
    Write-Host 'IndexNow: public key file verified successfully.'
}

function Submit-IndexNowBatch([string[]]$Urls) {
    if (-not $Urls -or $Urls.Count -eq 0) { return }

    $payload = New-IndexNowPayload $Urls

    try {
        $response = Invoke-WebRequest -UseBasicParsing -Method Post -Uri $IndexNowEndpoint -MaximumRedirection 0 -ContentType 'application/json; charset=utf-8' -Body $payload
        if ($response.StatusCode -notin 200, 202) {
            throw "IndexNow returned HTTP $($response.StatusCode)"
        }
        Write-Host "IndexNow accepted $($Urls.Count) URL(s). HTTP $($response.StatusCode)."
    } catch {
        $status = $null
        $body = ''
        if ($_.Exception.Response) {
            try { $status = [int]$_.Exception.Response.StatusCode } catch {}
            try {
                $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
                $body = $reader.ReadToEnd().Trim()
                $reader.Dispose()
            } catch {}
        }
        if ($status) {
            $detail = if ($body) { " Response: $body" } else { '' }
            throw "IndexNow submission failed with HTTP $status.$detail"
        }
        throw
    }
}

$currentCommit = & git -C $PSScriptRoot rev-parse --verify HEAD
if ($LASTEXITCODE -ne 0 -or -not $currentCommit) {
    throw 'Could not read the current Git commit.'
}

$stateRoot = if ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA 'PCBoardRepair' } else { Join-Path $env:TEMP 'PCBoardRepair' }
$stateFile = Join-Path $stateRoot "indexnow-$HostName-last-commit.txt"
New-Item -ItemType Directory -Path $stateRoot -Force | Out-Null

$lastCommit = ''
if (Test-Path $stateFile) {
    $lastCommit = (Get-Content $stateFile -Raw).Trim()
}

if ($lastCommit -eq $currentCommit) {
    Write-Host 'IndexNow: this commit was already submitted. Nothing to send.'
    exit 0
}

Test-IndexNowKey

$submitAll = $false
$changedFiles = @()

if ($lastCommit -cnotmatch '^[a-f0-9]{40,64}$') {
    $submitAll = $true
    Write-Host 'IndexNow: first run on this computer; submitting the full sitemap once.'
} else {
    & git -C $PSScriptRoot cat-file -e "$lastCommit^{commit}" 2>$null
    if ($LASTEXITCODE -ne 0) {
        $submitAll = $true
        Write-Host 'IndexNow: previous deploy commit is unavailable; submitting the full sitemap.'
    } else {
        $changedFiles = @(& git -C $PSScriptRoot diff --name-only "$lastCommit..$currentCommit")
        $globalBoardFiles = @(
            'src/index.js',
            'src/app.js',
            'src/seo-entry.js',
            'public/data/boards.json',
            'public/data/boards-large.json',
            'public/auth-ui.js',
            'public/data/bios.json',
            'scripts/build-sitemap.mjs',
            'scripts/site-seo.json',
            'public/sitemap.xml'
        )
        if ($changedFiles | Where-Object { $_ -in $globalBoardFiles }) {
            $submitAll = $true
            Write-Host 'IndexNow: sitemap or BoardView/search content changed; submitting the full sitemap.'
        }
    }
}

$urlsToSubmit = @(Get-LiveSitemapUrls)
if (-not $submitAll) {
    $changedPaths = @($changedFiles | Where-Object { $_ -cmatch '^public/.+\.html$' } | ForEach-Object {
        ($_ -creplace '^public', '') -creplace '(?<=/)index\.html$|\.html$', ''
    })
    $urlsToSubmit = @($urlsToSubmit | Where-Object { ([Uri]$_).AbsolutePath -cin $changedPaths })
}

if ($urlsToSubmit.Count -eq 0) {
    Write-Host 'IndexNow: no indexable page URLs changed; no submission needed.'
    Set-Content -Path $stateFile -Value $currentCommit -Encoding ASCII
    exit 0
}

for ($start = 0; $start -lt $urlsToSubmit.Count; $start += $batchSize) {
    $end = [Math]::Min($start + $batchSize - 1, $urlsToSubmit.Count - 1)
    $batch = @($urlsToSubmit[$start..$end])
    Submit-IndexNowBatch $batch
}

Set-Content -Path $stateFile -Value $currentCommit -Encoding ASCII
Write-Host "IndexNow submission complete. Total: $($urlsToSubmit.Count) URL(s)."
