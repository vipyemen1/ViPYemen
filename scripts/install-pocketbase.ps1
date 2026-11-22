# ViP Yemen — تنزيل PocketBase على ويندوز (مرة واحدة)
# يُستدعى تلقائياً من start.bat عند أول تشغيل.
$ErrorActionPreference = "Stop"

$version = "0.23.12"
$arch = if ([Environment]::Is64BitOperatingSystem) { "amd64" } else { "386" }
$root = Resolve-Path (Join-Path $PSScriptRoot "..")
$dest = Join-Path $root "pocketbase"
$exe = Join-Path $dest "pocketbase.exe"

if (Test-Path $exe) {
  Write-Host "[PocketBase] مثبّت مسبقاً: $exe"
  exit 0
}

New-Item -ItemType Directory -Force -Path $dest | Out-Null
$zip = Join-Path $env:TEMP "pocketbase_$version.zip"
$url = "https://github.com/pocketbase/pocketbase/releases/download/v$version/pocketbase_${version}_windows_$arch.zip"

Write-Host "[PocketBase] تنزيل $version ($arch)..."
Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing
Write-Host "[PocketBase] فك الضغط..."
Expand-Archive -Path $zip -DestinationPath $dest -Force
Remove-Item $zip -Force

if (-not (Test-Path $exe)) {
  Write-Error "فشل التنزيل — نزّل pocketbase_${version}_windows_$arch.zip يدوياً من GitHub Releases وفكّه في مجلد pocketbase/"
  exit 1
}

Write-Host "[PocketBase] جاهز: $exe"
