@echo off
setlocal
set "EDGE=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=C:\Program Files\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" (
  echo Microsoft Edge was not found.
  pause
  exit /b 1
)
start "" "%EDGE%" --user-data-dir="%~dp0app\wecom\edge-profile" --remote-debugging-port=9222 --no-first-run --no-default-browser-check "https://www1.szu.edu.cn/board/"
