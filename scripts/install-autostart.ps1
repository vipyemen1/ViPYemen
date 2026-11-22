# ViP Yemen — تشغيل تلقائي مع بدء ويندوز (مرة واحدة)
# ينشئ اختصاراً في مجلد Startup يشغّل start.bat عند فتح الجهاز.
$ErrorActionPreference = "Stop"

$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$target = Join-Path $root "start.bat"
if (-not (Test-Path $target)) {
  Write-Error "start.bat غير موجود في: $root"
  exit 1
}

$startup = [Environment]::GetFolderPath("Startup")
$link = Join-Path $startup "ViP Yemen.lnk"

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($link)
$shortcut.TargetPath = $target
$shortcut.WorkingDirectory = $root
$shortcut.WindowStyle = 7
$shortcut.Description = "تشغيل منصة ViP Yemen تلقائياً"
$shortcut.Save()

Write-Host "تم إنشاء التشغيل التلقائي:"
Write-Host "  $link"
Write-Host "سيبدأ ViP Yemen تلقائياً عند كل تشغيل للجهاز."
