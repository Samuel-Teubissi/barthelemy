# Installe Barthelemy (version serveur) ou le met a jour. Les donnees (%APPDATA%\Barthelemy) ne sont pas touchees.
[CmdletBinding()]
param(
    [string]$Dir = (Join-Path $env:LOCALAPPDATA 'Programs\BarthelemyServeur'),
    [string]$ZipPath,    # archive locale, au lieu de la derniere Release
    [switch]$NoSetup     # copie les fichiers sans raccourcis ni demarrage
)
$ErrorActionPreference = 'Stop'
$repo = 'Samuel-Teubissi/barthelemy'

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node -or [int]((& node -p 'process.versions.node') -split '\.')[0] -lt 24) {
    throw 'Barthelemy a besoin de Node.js 24 ou plus recent : https://nodejs.org'
}

$work = Join-Path ([IO.Path]::GetTempPath()) ("barthelemy-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $work | Out-Null
try {
    if (-not $ZipPath) {
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
        $release = Invoke-RestMethod "https://api.github.com/repos/$repo/releases/latest" -Headers @{ 'User-Agent' = 'barthelemy-install' }
        $zip = $release.assets | Where-Object name -eq 'barthelemy.zip'
        $sum = $release.assets | Where-Object name -eq 'barthelemy.zip.sha256'
        if (-not $zip -or -not $sum) { throw "La Release $($release.tag_name) est incomplete." }
        $ZipPath = Join-Path $work 'barthelemy.zip'
        Invoke-WebRequest $zip.browser_download_url -OutFile $ZipPath -UseBasicParsing
        Invoke-WebRequest $sum.browser_download_url -OutFile "$ZipPath.sha256" -UseBasicParsing
        $expected = ((Get-Content "$ZipPath.sha256" -Raw).Trim() -split '\s+')[0]
        if ((Get-FileHash $ZipPath -Algorithm SHA256).Hash -ne $expected) { throw "L'empreinte de l'archive ne correspond pas." }
    }
    $new = Join-Path $work 'app'
    Expand-Archive -LiteralPath $ZipPath -DestinationPath $new
    if (-not (Test-Path (Join-Path $new 'barthelemy.cmd'))) { throw 'Archive invalide.' }

    $update = Test-Path (Join-Path $Dir 'barthelemy.cmd')
    if (-not $update -and (Test-Path $Dir) -and (Get-ChildItem $Dir -Force)) { throw "Le dossier $Dir n'est pas vide." }
    $running = $false
    if ($update) {
        & (Join-Path $Dir 'barthelemy.cmd') status | Out-Null
        $running = $LASTEXITCODE -eq 0
        if ($running) {
            & (Join-Path $Dir 'barthelemy.cmd') stop
            if ($LASTEXITCODE -ne 0) { throw "Impossible d'arreter Barthelemy." }
        }
    }

    New-Item -ItemType Directory -Path (Split-Path $Dir) -Force | Out-Null
    $old = "$Dir.ancien"
    if (Test-Path $old) { Remove-Item $old -Recurse -Force }
    if (Test-Path $Dir) { Move-Item -LiteralPath $Dir -Destination $old }
    try { Copy-Item -LiteralPath $new -Destination $Dir -Recurse }
    catch {
        if (Test-Path $old) {
            if (Test-Path $Dir) { Remove-Item $Dir -Recurse -Force }
            Move-Item -LiteralPath $old -Destination $Dir
        }
        throw
    }
    if (Test-Path $old) { Remove-Item $old -Recurse -Force }

    if (-not $NoSetup) {
        $cmd = Join-Path $Dir 'barthelemy.cmd'
        # A la mise a jour, les reglages de demarrage de l'utilisateur sont conserves.
        $global:LASTEXITCODE = 0
        if (-not $update) { & $cmd install; if ($LASTEXITCODE -eq 0) { & $cmd open } }
        elseif ($running) { & $cmd start }
        if ($LASTEXITCODE -ne 0) { throw 'La mise en route a echoue.' }
    }
    Write-Host "Barthelemy est installe dans $Dir"
}
finally { Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue }
