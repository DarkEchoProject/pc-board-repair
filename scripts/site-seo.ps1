$SeoConfig = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'site-seo.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$CanonicalSite = [Uri]$SeoConfig.origin
if (-not $CanonicalSite.IsAbsoluteUri -or $CanonicalSite.Scheme -cne 'https' -or
    $SeoConfig.origin -cne $CanonicalSite.GetLeftPart([UriPartial]::Authority) -or
    $CanonicalSite.UserInfo -or -not $CanonicalSite.IsDefaultPort) {
    throw 'SEO origin must be a canonical HTTPS origin.'
}

function Read-CanonicalSitemap([string]$Content) {
    [xml]$xml = $Content
    $namespaces = New-Object System.Xml.XmlNamespaceManager($xml.NameTable)
    $namespaces.AddNamespace('s', 'http://www.sitemaps.org/schemas/sitemap/0.9')
    $entries = $xml.SelectNodes('/s:urlset/s:url', $namespaces)
    if ($entries.Count -lt 1 -or $entries.Count -gt 50000) {
        throw "Expected 1 to 50000 sitemap URLs in the official namespace; found $($entries.Count)."
    }

    $seen = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::Ordinal)
    foreach ($entry in $entries) {
        $locations = $entry.SelectNodes('s:loc', $namespaces)
        if ($locations.Count -ne 1) { throw 'Each sitemap entry must have exactly one loc.' }
        $text = $locations[0].InnerText.Trim()
        $url = $null
        if (-not [Uri]::TryCreate($text, [UriKind]::Absolute, [ref]$url) -or
            -not $text.StartsWith("$($SeoConfig.origin)/", [StringComparison]::Ordinal) -or
            $url.Fragment -or $url.AbsoluteUri -cne $text) {
            throw "Invalid or noncanonical sitemap URL: $text"
        }
        if ($url.AbsolutePath -match '^/(?:api|downloads?)(?:/|$)|^/(?:admin|login|404)(?:/|$)|\.html$') {
            throw "Obsolete or non-indexable sitemap URL: $text"
        }
        if (-not $seen.Add($text)) { throw "Duplicate sitemap URL: $text" }
        $text
    }
}
