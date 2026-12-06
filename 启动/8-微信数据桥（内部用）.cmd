@echo off
chcp 65001 >nul
cd /d "%~dp0.."

curl.exe -s http://127.0.0.1:8791/health >nul 2>nul
if not errorlevel 1 (
  echo WeChat DB sidecar is already running on 8791.
  exit /b 0
)

set "PY=%~dp0..\.venv-wechatauto\Scripts\python.exe"
if not exist "%PY%" (
  echo Python venv not found: .venv-wechatauto
  echo Run the setup first.
  exit /b 1
)

powershell.exe -NoProfile -WindowStyle Hidden -Command "Start-Process -FilePath '%PY%' -ArgumentList '%~dp0..\wechat-db-sidecar.py','--port','8791' -WorkingDirectory '%~dp0..' -WindowStyle Hidden"
for /l %%i in (1,1,20) do (
  curl.exe -s http://127.0.0.1:8791/health >nul 2>nul
  if not errorlevel 1 (
    echo WeChat DB sidecar is running on 8791.
    exit /b 0
  )
  ping 127.0.0.1 -n 2 >nul
)
echo WeChat DB sidecar did not start. Check that WeChat is logged in.
exit /b 1
