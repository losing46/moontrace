@echo off
chcp 65001 >nul
cd /d "%~dp0"
"%~dp0runtime\node\node.exe" "%~dp0install.mjs"
if errorlevel 1 (
  echo Installation did not finish. See the error above.
  pause
  exit /b 1
)
echo Open your configured cloud server and sign in to your account.
pause
