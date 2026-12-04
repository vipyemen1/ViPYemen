@echo off
echo Starting ViPYemen local stack...
echo.

echo [1/3] Starting PocketBase Local...
start "PocketBase" /B pocketbase serve --http="localhost:8090"
timeout /t 2 /nobreak >nul

echo [2/3] Starting sync worker...
start "SyncWorker" /B node workers/sync-worker.js
timeout /t 2 /nobreak >nul

echo [3/3] Starting site server...
start "Site" /B npm run dev

echo.
echo ViPYemen stack started.
echo Close these windows to stop.
pause
