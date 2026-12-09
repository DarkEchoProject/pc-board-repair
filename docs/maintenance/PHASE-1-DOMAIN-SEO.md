# Phase 1 domain and SEO maintenance

## Scope

Phase 1 uses `https://pcbrlab.com` for the sitemap and local SEO and IndexNow tools. The maintenance branch is `codex/pcbr-phase1-domain-seo`. Its baseline is `f105bb0eb90477765a9a71a8626b18273fedd21a`. SHA-256 verification matched all six existing files to their pre-edit backups.

## Validation

| Check | Result |
| --- | --- |
| Original tests at baseline | 25 passed, 1 failed. The BoardView sitemap test searched for the legacy host. |
| Original tests after changes | 26 passed |
| New regression tests | 5 passed |
| Sitemap | 5,774 unique canonical HTTPS URLs in valid XML. All 5,661 BoardView item paths match the directory and the catalog. |
| Catalogs and download URLs | The complete `public/` and `src/` trees match the baseline, including BIOS and BoardView data, download URL sources, and downloadable assets. |
| Read-only checks | Default predeploy and SEO checks and explicit IndexNow dry run exited successfully. SHA-256 and modification times matched for all 6,048 tracked or non-ignored repository files measured before and after the checks. |
| IndexNow | Offline payload validated in two batches of 5,000 and 774 URLs. |

## Running the checks

Run `PREDEPLOY-CHECK.ps1` and `SEO-CHECK.ps1` to validate existing artifacts. Each accepts `-Rebuild` for an explicitly approved regeneration of the sitemap, BoardView directory and homepage summary. The deployment wrapper validates existing artifacts and uses an offline IndexNow dry run. `SUBMIT-INDEXNOW.ps1 -DryRun` prints one JSON payload per batch using the local sitemap. The standalone `-Submit` option is reserved for a separately approved live operation.

## Legacy host and release conditions

The repository scan found 36 public files with legacy-host references, including source HTML metadata. The existing SEO response layer rewrites legacy canonical, social and structured-data metadata. The redirect alias and authentication origin entries remain in place for preview and compatibility. The static source HTML may still expose legacy metadata if served without the Worker. Historical documentation was preserved.

The real rebuild, live key and sitemap checks, and real IndexNow submission were outside this verification. Reverify live GitHub `main` before any future push, merge, or deployment.
