# Development and distribution

Use Node 24 LTS (baseline) or Node 26 LTS, the bundled npm, and Git. Run `npm ci`, then `npm run dev` for the museum. `npm run build` emits the core and CLI packages plus `apps/web/dist`. See [testing](TESTING.md) for Chromium setup and quality gates.

## Catalog maintenance

Edit case JSON and its paired fixtures together. Increase the revision, build the core and run `node scripts/validate.mjs --stamp`. Review generated fingerprint changes. Regenerate schemas with `npm run schema:write` after the core contract changes. The CLI rebuild assembles its data from catalog sources.

## Pages deployment

Use a public GitHub repository for the free Pages deployment. In Settings → Pages, select GitHub Actions as the source. The workflow builds on pushes to `main`. Dispatch the first deployment manually, then set the repository variable `GLITCHMUSEUM_DEPLOY_ON_PUSH` to `true` if future pushes should publish automatically. The Vite build uses relative assets and the app uses hash routes, so direct exhibit links work within the project path. The workflow supplies the repo identity for GitHub links. The production HTML only loads first-party assets. Preview a production build locally with `npm run preview -w @glitchmuseum/web`.

The workflow's verification job runs the desktop and mobile Playwright suite against the deployment URL. To repeat that check locally, set `GLITCHMUSEUM_PUBLIC_URL` to the verified HTTPS site root and run `npm run test:e2e`. Set the repository variable `GLITCHMUSEUM_SITE_URL` if Pages uses a custom domain and the social card should link to it.

## Verify release checksums

GlitchMuseum v0.3.0 includes a `SHA256SUMS.txt` manifest. Download both that file and the named asset before installing or unpacking the asset. For example, to verify `glitchmuseum-0.3.0.tar.gz` from v0.3.0 on Linux:

```sh
curl -fLO https://github.com/fulminegit/glitchmuseum/releases/download/v0.3.0/SHA256SUMS.txt
curl -fLO https://github.com/fulminegit/glitchmuseum/releases/download/v0.3.0/glitchmuseum-0.3.0.tar.gz

# The published manifest uses CRLF line endings; normalize them for shell tools.
set -euo pipefail
tr -d '\r' < SHA256SUMS.txt > SHA256SUMS.unix.txt
grep '  glitchmuseum-0.3.0.tar.gz$' SHA256SUMS.unix.txt | sha256sum -c -
```

A successful check prints `glitchmuseum-0.3.0.tar.gz: OK`. To compare the hashes visually instead, run `sha256sum glitchmuseum-0.3.0.tar.gz` and compare its 64-character result with the manifest entry.

On Windows PowerShell, verify the same release asset with `Get-FileHash`:

```powershell
$ErrorActionPreference = "Stop"
$Asset = "glitchmuseum-0.3.0.tar.gz"
$Line = Get-Content SHA256SUMS.txt |
  Where-Object { $_ -match ("  " + [regex]::Escape($Asset) + "$") }
if (-not $Line) {
  throw "Manifest entry for $Asset was not found"
}
$Expected = ($Line -split "\s+")[0]
$Actual = (Get-FileHash -Algorithm SHA256 $Asset).Hash.ToLowerInvariant()

if ($Actual -ne $Expected) {
  throw "SHA-256 mismatch for $Asset"
}
"SHA-256 match: $Asset"
```

The PowerShell command prints `SHA-256 match: glitchmuseum-0.3.0.tar.gz` when the hash equals the manifest. A mismatch means that the asset bytes and manifest entry do not belong together: do not install or unpack the asset as trusted, and re-download both files from the official release before investigating further.

## npm release

The published npm packages are [Core](https://www.npmjs.com/package/glitchmuseum-core), [Spec](https://www.npmjs.com/package/glitchmuseum-spec), [CLI](https://www.npmjs.com/package/glitchmuseum), and [MCP](https://www.npmjs.com/package/glitchmuseum-mcp). Check version availability and owner access before publishing. Build with the full quality gate and run `npm pack --dry-run -w glitchmuseum-core -w glitchmuseum-spec -w glitchmuseum -w glitchmuseum-mcp`. Inspect the tarballs for notices, executables, data, and types. Use an authorized npm account to publish Core, Spec, CLI, then MCP. Confirm registry installation and execution in a clean consumer directory. [Release notes](RELEASE-v0.3.0.md)
