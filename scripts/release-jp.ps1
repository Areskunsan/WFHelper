# Builds the WFHelperJP installer and publishes it as a GitHub release on this fork.
# The in-app updater reads the latest published (non-draft) release of the repository
# named in package.json "build.publish", so the three files below must all be attached:
#   WFHelperJP-<version>-Setup.exe, its .blockmap, and latest.yml.
#
# Usage (from the repository root, on a clean, pushed commit):
#   pwsh scripts/release-jp.ps1 -Version 1.0.0            # build and publish
#   pwsh scripts/release-jp.ps1 -Version 1.0.0 -Draft     # publish as a draft to check first
#   pwsh scripts/release-jp.ps1 -Version 1.0.0 -BuildOnly # build only, publish nothing
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$Version,
  [switch]$Draft,
  [switch]$BuildOnly,
  [string]$Repo = 'Areskunsan/WFHelper'
)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)

function Invoke-Step([string]$Label, [scriptblock]$Step) {
  Write-Host "==> $Label"
  & $Step
  if ($LASTEXITCODE -ne 0) { throw "$Label failed (exit $LASTEXITCODE)" }
}

$tag = "v$Version"
$commit = (git rev-parse HEAD).Trim()

if (git status --porcelain --untracked-files=no) { throw 'Working tree has uncommitted changes. Commit or discard them first.' }

if (-not $BuildOnly) {
  gh auth status 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'gh is not signed in. Run: gh auth login' }
  # A release needs its commit on GitHub, or the tag would point at nothing.
  git fetch --quiet origin 2>$null
  $onRemote = git branch -r --contains $commit 2>$null
  if (-not $onRemote) { throw "Commit $commit is not pushed. Push the branch first." }
  gh release view $tag --repo $Repo 2>&1 | Out-Null
  if ($LASTEXITCODE -eq 0) { throw "Release $tag already exists on $Repo. Pick a new version." }
}

$packagePath = Join-Path (Get-Location) 'package.json'
$originalPackage = Get-Content -LiteralPath $packagePath -Raw

try {
  # The build embeds the version from package.json; it is put back afterwards.
  Invoke-Step "set version $Version" { pnpm version $Version --no-git-tag-version --allow-same-version }

  # Release builds talk to the price backend through a short-lived token.
  $env:VITE_WFM_BACKEND_BOOTSTRAP_ENABLED = '1'
  $env:VITE_WFM_BACKEND_DIRECT_FALLBACK = 'high'

  Invoke-Step 'check riven OCR models' { pnpm run verify:onnx-models }
  Invoke-Step 'build' { pnpm run build }
  Invoke-Step 'package installer' { pnpm exec electron-builder --win nsis --publish never }
}
finally {
  Set-Content -LiteralPath $packagePath -Value $originalPackage -NoNewline -Encoding utf8
}

$setup = "release/WFHelperJP-$Version-Setup.exe"
$assets = @($setup, "$setup.blockmap", 'release/latest.yml')
foreach ($path in $assets) {
  if (-not (Test-Path -LiteralPath $path)) { throw "Missing build output: $path" }
}
Write-Host ''
$assets | ForEach-Object { '{0}  {1:N1} MB' -f $_, ((Get-Item -LiteralPath $_).Length / 1MB) }

if ($BuildOnly) { Write-Host 'Build only: nothing published.'; return }

$releaseArgs = @('release', 'create', $tag) + $assets + @(
  '--repo', $Repo, '--target', $commit, '--title', "WFHelperJP $Version", '--generate-notes'
)
if ($Draft) { $releaseArgs += '--draft' }
Invoke-Step "publish $tag" { gh @releaseArgs }
Write-Host "Published $tag on $Repo."
