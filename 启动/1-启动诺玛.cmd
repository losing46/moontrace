@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0.."

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo 没找到 Node.js。
  echo 请先装 Node.js 20 或更新版本：https://nodejs.org/
  echo.
  pause
  exit /b 1
)

rem 如果月痕已经在跑，直接打开本机页面。
curl.exe -fsS -o nul http://127.0.0.1:8787/api/health >nul 2>nul
if not errorlevel 1 goto open

echo.
echo 正在启动月痕...
start "NORMA Server" cmd /k "node server.mjs"

set /a tries=0
:wait
ping 127.0.0.1 -n 2 >nul
set /a tries+=1
curl.exe -fsS -o nul http://127.0.0.1:8787/api/health >nul 2>nul
if not errorlevel 1 goto open
if %tries% GEQ 15 goto failed
goto wait

:open
if exist ".venv-wechatauto\Scripts\python.exe" (
  start "NORMA WeChat DB" /min "%~dp08-微信数据桥（内部用）.cmd"
) else (
  echo   （没有微信桥环境，跳过微信；核心功能不受影响）
)
rem 打开本机页面；云同步是可选的，不依赖它也能用。
if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" (
  start "" "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --new-window "http://127.0.0.1:8787"
) else if exist "C:\Program Files\Microsoft\Edge\Application\msedge.exe" (
  start "" "C:\Program Files\Microsoft\Edge\Application\msedge.exe" --new-window "http://127.0.0.1:8787"
) else (
  start "" "http://127.0.0.1:8787"
)
exit /b 0

:failed
echo.
echo 月痕 15 秒内没有启动。
echo 看那个 "NORMA Server" 黑窗口里的报错。
echo.
pause
exit /b 1
