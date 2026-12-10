param([switch]$Rebuild)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 2.0

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Push-Location -LiteralPath $root
try {

    . (Join-Path $root 'scripts\site-seo.ps1')
    $Site = $SeoConfig.origin
    $SitemapPath = 'public\sitemap.xml'
    $DirectoryPath = 'public\boardview\directory.html'
    $RobotsPath = 'public\robots.txt'
    $script:failed = $false

    function Pass([string]$message) {
        Write-Host "[PASS] $message" -ForegroundColor Green
    }

    function Fail([string]$message) {
        Write-Host "[FAIL] $message" -ForegroundColor Red
        $script:failed = $true
    }

    function Require-File([string]$path) {
        if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
            Fail "Missing required SEO file: $path"
            return $false
        }
        return $true
    }

    Write-Host '=========================================='
    Write-Host 'PC Board Repair - SEO / Sitemap checks'
    Write-Host '=========================================='
    Write-Host ''

    if ($Rebuild) {
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root 'BUILD-SITEMAP.ps1')
        if ($LASTEXITCODE -ne 0) { throw 'BUILD-SITEMAP.ps1 failed.' }
    }

    if (-not (Require-File $SitemapPath)) { exit 1 }
    if (-not (Require-File $DirectoryPath)) { exit 1 }
    if (-not (Require-File $RobotsPath)) { exit 1 }

    $sitemapRaw = Get-Content -LiteralPath $SitemapPath -Raw -Encoding UTF8
    $directoryRaw = Get-Content -LiteralPath $DirectoryPath -Raw -Encoding UTF8
    $robotsRaw = Get-Content -LiteralPath $RobotsPath -Raw -Encoding UTF8

    try {
        $urls = @(Read-CanonicalSitemap $sitemapRaw)
        Pass "sitemap.xml contains $($urls.Count) unique canonical HTTPS URLs"
    }
    catch {
        Fail $_.Exception.Message
        exit 1
    }

    $sitemapBytes = (Get-Item -LiteralPath $SitemapPath).Length
    if ($sitemapBytes -le 52428800) {
        Pass "sitemap.xml size is within the 50 MB limit ($sitemapBytes bytes)"
    }
    else {
        Fail "sitemap.xml exceeds the 50 MB uncompressed limit ($sitemapBytes bytes)"
    }

    $featuredUrl = "$Site/boardview/featured"
    $directoryUrl = "$Site/boardview/directory"
    $requiredUrls = @(
        "$Site/",
        "$Site/boardview/",
        $featuredUrl,
        $directoryUrl
    )
    foreach ($requiredUrl in $requiredUrls) {
        if ($urls -contains $requiredUrl) {
            Pass "Required sitemap URL present: $requiredUrl"
        }
        else {
            Fail "Required sitemap URL missing: $requiredUrl"
        }
    }

    $sitemapBoardPaths = @($urls | Where-Object { $_ -clike "$Site/boardview/item/*" } | ForEach-Object { ([Uri]$_).AbsolutePath })
    $directoryBoardPaths = @(
        [regex]::Matches($directoryRaw, 'href="(?<path>/boardview/item/[^"]+)"') |
            ForEach-Object { [Net.WebUtility]::HtmlDecode($_.Groups['path'].Value) }
    )

    $sitemapBoardUnique = @($sitemapBoardPaths | Sort-Object -Unique)
    $directoryBoardUnique = @($directoryBoardPaths | Sort-Object -Unique)

    if ($sitemapBoardPaths.Count -eq $sitemapBoardUnique.Count) {
        Pass "BoardView sitemap URLs are unique ($($sitemapBoardUnique.Count))"
    }
    else {
        Fail 'Duplicate BoardView item URLs found in sitemap.xml'
    }

    if ($directoryBoardPaths.Count -eq $directoryBoardUnique.Count) {
        Pass "BoardView directory links are unique ($($directoryBoardUnique.Count))"
    }
    else {
        Fail 'Duplicate BoardView item links found in directory.html'
    }

    $differences = @(Compare-Object -ReferenceObject $sitemapBoardUnique -DifferenceObject $directoryBoardUnique)
    if ($differences.Count -eq 0 -and $sitemapBoardUnique.Count -gt 100) {
        Pass "BoardView sitemap and HTML directory match exactly ($($sitemapBoardUnique.Count) item URLs)"
    }
    else {
        Fail "BoardView sitemap/directory mismatch: $($differences.Count) difference(s)"
    }

    $expectedCanonical = '<link rel="canonical" href="{0}">' -f $directoryUrl
    if ($directoryRaw -match '<meta\s+name="robots"\s+content="index,follow"' -and
        $directoryRaw -match [regex]::Escape($expectedCanonical)) {
        Pass 'BoardView directory is indexable and has the correct canonical URL'
    }
    else {
        Fail 'BoardView directory robots/canonical metadata is missing or incorrect'
    }

    if ($robotsRaw -match '(?im)^\s*User-agent:\s*\*\s*$' -and
        $robotsRaw -match '(?im)^\s*Allow:\s*/\s*$') {
        Pass 'robots.txt allows normal site crawling'
    }
    else {
        Fail 'robots.txt does not clearly allow normal crawling'
    }

    $expectedSitemapLine = 'Sitemap: {0}/sitemap.xml' -f $Site
    if ($robotsRaw -match [regex]::Escape($expectedSitemapLine)) {
        Pass 'robots.txt advertises the canonical sitemap URL'
    }
    else {
        Fail 'robots.txt does not advertise the canonical sitemap URL'
    }

    $articleSchemaCount = 0
    $articleSchemaErrors = 0
    foreach ($page in Get-ChildItem -LiteralPath 'public' -Recurse -File -Filter '*.html') {
        $html = Get-Content -LiteralPath $page.FullName -Raw -Encoding UTF8
        $canonical = [regex]::Match($html, '(?i)<link\s+rel="canonical"\s+href="([^"]+)"')
        if (-not $canonical.Success) { continue }

        foreach ($block in [regex]::Matches($html, '(?is)<script\s+type="application/ld\+json"[^>]*>(.*?)</script>')) {
            try {
                $schema = ConvertFrom-Json -InputObject $block.Groups[1].Value
                $property = $schema.PSObject.Properties['mainEntityOfPage']
                if ($null -eq $property -or $null -eq $property.Value) { continue }
                $entity = $property.Value
                if ($entity -isnot [string]) {
                    $id = $entity.PSObject.Properties['@id']
                    if ($null -eq $id) { continue }
                    $entity = $id.Value
                }
                if ([string]::IsNullOrWhiteSpace($entity)) { continue }
                $articleSchemaCount++
                if ($entity -cne $canonical.Groups[1].Value) {
                    $articleSchemaErrors++
                    Fail "Structured data points to a different URL than the canonical: $($page.FullName)"
                }
            }
            catch {
                $articleSchemaErrors++
                Fail "Invalid structured data: $($page.FullName) - $($_.Exception.Message)"
            }
        }
    }
    if ($articleSchemaErrors -eq 0) {
        Pass "Structured data matches the canonical in $articleSchemaCount page(s)"
    }

    Write-Host ''
    if ($script:failed) {
        Write-Host 'SEO / SITEMAP CHECK FAILED. Deployment has been stopped.' -ForegroundColor Red
        exit 1
    }

    Write-Host 'ALL SEO / SITEMAP CHECKS PASSED.' -ForegroundColor Green
    exit 0
}
finally {
    Pop-Location
}
