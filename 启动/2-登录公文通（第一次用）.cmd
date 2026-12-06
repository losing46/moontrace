@echo off
chcp 65001 >nul
title Open SZU Board - login once (Noma)
set "EDGE=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=C:\Program Files\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" (
  echo Microsoft Edge was not found.
  echo 公文通采集需要 Edge；其他功能不受影响。
  pause
  exit /b 1
)
start "" "%EDGE%" --user-data-dir="%~dp0..\wecom\edge-profile" --remote-debugging-port=9222 --no-first-run --no-default-browser-check "https://www1.szu.edu.cn/board/"
echo.
echo A separate Edge window will open (it keeps its own profile under wecom\edge-profile).
echo Please log in with WeChat QR until you can see the board list.
echo Keep that window open, then tell Noma: done
pause >nul
