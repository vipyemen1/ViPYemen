@echo off
chcp 65001 >nul
title ViPYemen - One click startup
cd /d "%~dp0"
setlocal

echo ================================================
echo   ViPYemen - PocketBase + Sync + Web
echo ================================================

where node >nul 2>nul || (echo [ERROR] Install Node.js 22+ and retry.& pause & exit /b 1)
where npm >nul 2>nul || (echo [ERROR] npm is required.& pause & exit /b 1)
if not exist logs mkdir logs
if not exist pocketbase\pocketbase.exe (
  echo [1/6] Installing PocketBase...
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-pocketbase.ps1 || exit /b 1
)
if not exist node_modules (
  echo [2/6] Installing project dependencies...
  call npm ci --ignore-scripts || exit /b 1
)
if not exist dist\index.html (
  echo [3/6] Building the web application...
  call npm run build || exit /b 1
)

echo [4/6] Starting local PocketBase...
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://127.0.0.1:8090/api/health | Out-Null; exit 0 } catch { exit 1 }"
if errorlevel 1 start "ViPYemen PocketBase" /min cmd /c ""%CD%\pocketbase\pocketbase.exe" serve --http=127.0.0.1:8090 --dir="%CD%\pocketbase\pb_data" >> "%CD%\logs\pocketbase.log" 2>&1"
timeout /t 3 /nobreak >nul

echo [5/6] Applying non-destructive PocketBase schema...
node --env-file-if-exists=.env scripts\pb-bootstrap.mjs >> logs\bootstrap.log 2>&1

echo [6/6] Starting sync worker and local web server...
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://127.0.0.1:4173/ | Out-Null; exit 0 } catch { exit 1 }"
if errorlevel 1 start "ViPYemen Site" /min cmd /c "node --env-file-if-exists=.env scripts\serve.mjs >> logs\site.log 2>&1"
start "ViPYemen Sync" /min cmd /c "node --env-file-if-exists=.env workers\sync-worker.js >> logs\sync.log 2>&1"

rem Register this launcher in the current user's Startup folder once.
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-autostart.ps1 >nul 2>&1

echo.
echo Web:        http://127.0.0.1:4173
echo PocketBase: http://127.0.0.1:8090/_/
echo Logs:      logs\
echo.
start "" http://127.0.0.1:4173
exit /b 0
