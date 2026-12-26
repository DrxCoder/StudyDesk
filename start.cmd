@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [StudyDesk] Node.js was not found in PATH.
  echo Please install Node.js 18 or newer from https://nodejs.org/
  echo.
  pause
  exit /b 1
)

echo [StudyDesk] Starting local server on http://127.0.0.1:4173 ...
node server.mjs --open
if errorlevel 1 (
  echo.
  echo [StudyDesk] Server stopped with an error.
  pause
)
endlocal
