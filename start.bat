@echo off
setlocal
cd /d "%~dp0"
docker compose up -d --build --wait
if errorlevel 1 (
  pause
  exit /b 1
)
for /f "tokens=2 delims=:" %%P in ('docker compose port game 8080 ^| findstr /b "127.0.0.1:"') do start "" "http://127.0.0.1:%%P/"
