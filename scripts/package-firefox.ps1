$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$distDir = 'dist-firefox'

if (-not (Test-Path $distDir -PathType Container)) {
    throw "Required Firefox build directory '$distDir' is missing. Run 'npm run build:firefox' first."
}

# Verify required root and runtime entry files in dist-firefox/
$requiredFiles = @(
    'manifest.json',
    'service-worker.js',
    'isolated-probe.js',
    'main-probe.js',
    'network-probe.js',
    'canvas.html',
    'popup/index.html'
)

foreach ($relPath in $requiredFiles) {
    $fullPath = Join-Path $distDir $relPath
    if (-not (Test-Path $fullPath -PathType Leaf)) {
        throw "Missing required Firefox extension runtime file: $fullPath"
    }
}

# Parse and validate dist-firefox/manifest.json
$manifestPath = Join-Path $distDir 'manifest.json'
$manifest = Get-Content -Path $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $manifest.version) {
    throw "Invalid Firefox manifest.json: missing 'version' field."
}
if ($manifest.manifest_version -ne 3) {
    throw "Invalid Firefox manifest.json: expected manifest_version 3."
}
if (-not $manifest.background -or -not $manifest.background.scripts -or $manifest.background.scripts.Count -eq 0) {
    throw "Invalid Firefox manifest.json: missing 'background.scripts'."
}
if ($manifest.background.service_worker) {
    throw "Invalid Firefox manifest.json: 'background.service_worker' must not be present in Firefox package."
}
if (-not $manifest.browser_specific_settings -or -not $manifest.browser_specific_settings.gecko -or -not $manifest.browser_specific_settings.gecko.id) {
    throw "Invalid Firefox manifest.json: missing 'browser_specific_settings.gecko.id'."
}

$version = [string]$manifest.version
$stageDir = "release/sitestack-v$version-firefox"
$zipPath = "release/sitestack-v$version-firefox.zip"

$manifestRefs = @()
foreach ($bgScript in $manifest.background.scripts) {
    $manifestRefs += [string]$bgScript
}
if ($manifest.action -and $manifest.action.default_popup) {
    $manifestRefs += $manifest.action.default_popup
}
if ($manifest.action -and $manifest.action.default_icon) {
    foreach ($prop in $manifest.action.default_icon.PSObject.Properties) {
        $manifestRefs += [string]$prop.Value
    }
}
if ($manifest.icons) {
    foreach ($prop in $manifest.icons.PSObject.Properties) {
        $manifestRefs += [string]$prop.Value
    }
}

foreach ($ref in ($manifestRefs | Select-Object -Unique)) {
    $resolved = Join-Path $distDir $ref
    if (-not (Test-Path $resolved -PathType Leaf)) {
        throw "Firefox manifest references missing file: $resolved"
    }
}

# Validate all JS/CSS/icon references inside built HTML entrypoints
$htmlEntries = @('popup/index.html', 'canvas.html')
foreach ($htmlRel in $htmlEntries) {
    $htmlContent = Get-Content -Path (Join-Path $distDir $htmlRel) -Raw -Encoding UTF8
    $matches = [regex]::Matches($htmlContent, '(?:src|href)="(/assets/[^"]+|/icons/[^"]+)"')
    foreach ($m in $matches) {
        $assetRel = $m.Groups[1].Value.TrimStart('/')
        $assetFull = Join-Path $distDir $assetRel
        if (-not (Test-Path $assetFull -PathType Leaf)) {
            throw "HTML entrypoint '$htmlRel' references missing build asset: $assetFull"
        }
    }
}

# Verify non-empty production assets without bundling source maps or dev files
$runtimeAssets = Get-ChildItem -Path (Join-Path $distDir 'assets') -File | Where-Object {
    $_.Extension -ne '.map' -and ($_.Extension -in @('.js', '.css', '.png', '.svg', '.webp', '.woff2'))
}
if (-not $runtimeAssets -or $runtimeAssets.Count -eq 0) {
    throw "No runtime assets found under '$distDir/assets'."
}

# Prepare clean staging directory solely for this Firefox release target
if (Test-Path $stageDir) { Remove-Item -Recurse -Force $stageDir }
New-Item -ItemType Directory -Force -Path $stageDir | Out-Null
New-Item -ItemType Directory -Force -Path "$stageDir/assets" | Out-Null
New-Item -ItemType Directory -Force -Path "$stageDir/icons" | Out-Null
New-Item -ItemType Directory -Force -Path "$stageDir/popup" | Out-Null

# Stage verified extension runtime files (manifest.json at root)
Copy-Item (Join-Path $distDir 'manifest.json') "$stageDir/"
Copy-Item (Join-Path $distDir 'service-worker.js') "$stageDir/"
Copy-Item (Join-Path $distDir 'isolated-probe.js') "$stageDir/"
Copy-Item (Join-Path $distDir 'main-probe.js') "$stageDir/"
Copy-Item (Join-Path $distDir 'network-probe.js') "$stageDir/"
Copy-Item (Join-Path $distDir 'canvas.html') "$stageDir/"
Copy-Item (Join-Path $distDir 'popup/index.html') "$stageDir/popup/"

foreach ($asset in $runtimeAssets) {
    Copy-Item $asset.FullName "$stageDir/assets/"
}

Get-ChildItem -Path (Join-Path $distDir 'icons') -File -Filter '*.png' | ForEach-Object {
    Copy-Item $_.FullName "$stageDir/icons/"
}

# Ensure no source maps, TypeScript sources, or secret files entered the stage directory
$disallowed = Get-ChildItem -Path $stageDir -Recurse -File | Where-Object {
    $_.Extension -eq '.map' -or $_.Name -match '^\.env|\.pem$|\.key$|\.ts$|\.tsx$'
}
if ($disallowed -and $disallowed.Count -gt 0) {
    $badList = ($disallowed | ForEach-Object { $_.FullName }) -join ', '
    throw "Disallowed files staged: $badList"
}

New-Item -ItemType Directory -Force -Path (Split-Path $zipPath) | Out-Null
if (Test-Path $zipPath) { Remove-Item -Force $zipPath }

# Create ZIP archive with manifest.json at root and clean POSIX forward-slash paths (no ./ prefix)
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$stageRoot = (Resolve-Path $stageDir).Path
$zipFullPath = Join-Path (Resolve-Path (Split-Path $zipPath)).Path (Split-Path $zipPath -Leaf)
$archive = [System.IO.Compression.ZipFile]::Open($zipFullPath, [System.IO.Compression.ZipArchiveMode]::Create)
try {
    $stagedFiles = Get-ChildItem -Path $stageRoot -Recurse -File | Sort-Object FullName
    foreach ($file in $stagedFiles) {
        $entryName = $file.FullName.Substring($stageRoot.Length + 1).Replace('\', '/')
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $archive,
            $file.FullName,
            $entryName,
            [System.IO.Compression.CompressionLevel]::Optimal
        ) | Out-Null
    }
}
finally {
    $archive.Dispose()
}

if (-not (Test-Path $zipPath -PathType Leaf)) {
    throw "Expected Firefox release ZIP was not created: $zipPath"
}

$zipInfo = Get-Item $zipPath
$hash = Get-FileHash -Path $zipPath -Algorithm SHA256
Write-Host "Created $zipPath successfully (version=$($manifest.version), size=$($zipInfo.Length) bytes)."
Write-Host "SHA256: $($hash.Hash)"
