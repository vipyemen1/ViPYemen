@echo off
chcp 65001 >nul
title ViP Yemen — إيقاف الخدمات
echo إيقاف عمليات ViP Yemen...

taskkill /FI "WINDOWTITLE eq ViP PocketBase*" /T /F >nul 2>nul
taskkill /FI "WINDOWTITLE eq ViP Sync*" /T /F >nul 2>nul
taskkill /FI "WINDOWTITLE eq ViP Site*" /T /F >nul 2>nul

for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":8090" ^| findstr "LISTENING"') do taskkill /PID %%p /F >nul 2>nul
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":4173" ^| findstr "LISTENING"') do taskkill /PID %%p /F >nul 2>nul

echo تم الإيقاف. الموقع يبقى متاحاً من Vercel/Supabase.
timeout /t 3 /nobreak >nul
