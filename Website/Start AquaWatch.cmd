@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 24 or later and restart this window. & pause & exit /b 1)
node launcher.mjs start
if errorlevel 1 pause
