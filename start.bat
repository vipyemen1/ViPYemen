@echo off
chcp 65001 >nul
title ViP Yemen — تشغيل تلقائي
cd /d "%~dp0"
setlocal

echo ============================================================
echo   ViP Yemen — تشغيل المنصة (PocketBase + المزامنة + الموقع)
echo ============================================================

where node >nul 2>nul
if errorlevel 1 (
  echo [خطأ] Node.js غير مثبّت. ثبّته من https://nodejs.org ثم أعد تشغيل الملف.
  pause
  exit /b 1
)

if not exist "logs" mkdir "logs"

if not exist "pocketbase\pocketbase.exe" (
  echo [1/4] تنزيل PocketBase أول مرة...
  powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\install-pocketbase.ps1"
)

if not exist "node_modules" (
  echo [2/4] تثبيت الحزم...
  call npm ci --ignore-scripts
)

if not exist "dist\index.html" (
  echo [3/4] بناء الموقع...
  call npm run build
)

echo [4/4] تشغيل الخدمات...
start "ViP PocketBase" /min "pocketbase\pocketbase.exe" serve --http=127.0.0.1:8090 --dir="pocketbase\pb_data"
timeout /t 3 /nobreak >nul

start "ViP Sync" /min cmd /c "node workers\sync-worker.js >> logs\sync.log 2>&1"
start "ViP Site" /min cmd /c "node scripts\serve.mjs >> logs\site.log 2>&1"
timeout /t 2 /nobreak >nul

echo.
echo   الموقع:      http://127.0.0.1:4173
echo   PocketBase:  http://127.0.0.1:8090/_/
echo   السجلات:     logs\pocketbase.log / logs\sync.log / logs\site.log
echo.
start "" http://127.0.0.1:4173

echo لإيقاف كل الخدمات: scripts\stop.bat
exit /b 0
