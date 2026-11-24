<#
.SYNOPSIS
    Packages EmberTracker as an MSIX for the Microsoft Store.

.DESCRIPTION
    Builds the release executable (unless -SkipBuild), lays it out with the tile logos and a filled-in
    AppxManifest.xml in src-tauri/target/msix/layout, and packs that into
    src-tauri/target/msix/EmberTracker_<version>_x64.msix with makeappx from the Windows SDK.

    The package is left unsigned: the Store signs it on submission. For a Store upload, pass the identity
    values from Partner Center (Product identity page). The defaults are only good for a local test install.

.EXAMPLE
    ./scripts/build-msix.ps1 -IdentityName 12345Jelmer.EmberTracker -Publisher "CN=ABCD1234-..." -PublisherDisplayName "Jelmer Portegijs"

.EXAMPLE
    ./scripts/build-msix.ps1 -Install
    Builds with test identity values and registers the layout folder as an installed app (needs Developer Mode).
#>
param(
    [string]$IdentityName = "EmberTracker.Dev",
    [string]$Publisher = "CN=EmberTracker Dev",
    [string]$PublisherDisplayName = "EmberTracker",
    [switch]$SkipBuild,
    [switch]$Install
)

$ErrorActionPreference = "Stop"

$root = Split-Path $PSScriptRoot -Parent
$tauriDir = Join-Path $root "src-tauri"
$outDir = Join-Path $tauriDir "target\msix"
$layout = Join-Path $outDir "layout"

$config = Get-Content (Join-Path $tauriDir "tauri.conf.json") -Raw | ConvertFrom-Json
if ($config.version -notmatch '^\d+\.\d+\.\d+$') { throw "Version '$($config.version)' isn't major.minor.patch." }
# The Store requires the fourth part to be 0.
$version = "$($config.version).0"
$description = (Select-String -Path (Join-Path $tauriDir "Cargo.toml") -Pattern '^description\s*=\s*"(.*)"').Matches[0].Groups[1].Value

if (-not $SkipBuild) {
    Push-Location $root
    try {
        npx tauri build --no-bundle
        if ($LASTEXITCODE -ne 0) { throw "tauri build failed." }
    } finally {
        Pop-Location
    }
}

$exe = Join-Path $tauriDir "target\release\embertracker.exe"
if (-not (Test-Path $exe)) { throw "$exe not found; build first or drop -SkipBuild." }

if (Test-Path $layout) { Remove-Item $layout -Recurse -Force }
New-Item -ItemType Directory -Path (Join-Path $layout "Assets") -Force | Out-Null
Copy-Item $exe (Join-Path $layout "EmberTracker.exe")
foreach ($logo in "StoreLogo.png", "Square44x44Logo.png", "Square150x150Logo.png") {
    Copy-Item (Join-Path $tauriDir "icons\$logo") (Join-Path $layout "Assets\$logo")
}

$tokens = [ordered]@{
    '$IDENTITY_NAME$'          = $IdentityName
    '$PUBLISHER_DISPLAY_NAME$' = $PublisherDisplayName
    '$PUBLISHER$'              = $Publisher
    '$VERSION$'                = $version
    '$DESCRIPTION$'            = $description
}
$manifest = Get-Content (Join-Path $tauriDir "msix\AppxManifest.xml") -Raw
foreach ($token in $tokens.Keys) {
    $manifest = $manifest.Replace($token, [System.Security.SecurityElement]::Escape($tokens[$token]))
}
[System.IO.File]::WriteAllText((Join-Path $layout "AppxManifest.xml"), $manifest, (New-Object System.Text.UTF8Encoding $false))

$makeappx = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\makeappx.exe" -ErrorAction SilentlyContinue |
    Sort-Object { [version]$_.Directory.Parent.Name } -Descending |
    Select-Object -First 1
if (-not $makeappx) { throw "makeappx.exe not found; install the Windows SDK." }

$msix = Join-Path $outDir "EmberTracker_$($config.version)_x64.msix"
& $makeappx.FullName pack /o /d $layout /p $msix
if ($LASTEXITCODE -ne 0) { throw "makeappx failed." }
Write-Host "Packed $msix"

if ($Install) {
    Add-AppxPackage -Register (Join-Path $layout "AppxManifest.xml")
    Write-Host "Registered EmberTracker from $layout; start it from the Start menu."
}
