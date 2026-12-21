@echo off
setlocal
cd /d "%~dp0"
if not exist ".git" (
  echo For a ZIP installation, extract the new complete ZIP in a fresh directory.
  pause
  exit /b 1
)
git pull --ff-only
if errorlevel 1 (
  pause
  exit /b 1
)
call start.bat
