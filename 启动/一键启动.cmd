@echo off
chcp 65001 >nul
title MOONTRACE · 一键启动
cd /d "%~dp0.."
setlocal

echo.
echo MOONTRACE / 月痕 · 一键启动
echo ==========================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo 没找到 Node.js。请先安装 Node.js 20 或更新版本：
  echo   https://nodejs.org/
  start "" "https://nodejs.org/"
  echo.
  pause
  exit /b 1
)

rem ---------- 可选：微信环境（失败不影响核心）----------
if "%NORMA_SKIP_WECHAT%"=="1" goto server
set "PYCMD="
py -3.12 -V >nul 2>nul && set "PYCMD=py -3.12"
if not defined PYCMD (
  python -c "import sys; raise SystemExit(0 if sys.version_info>=(3,12) else 1)" >nul 2>nul && set "PYCMD=python"
)
if not defined PYCMD (
  echo [提示] 没找到 Python 3.12，跳过微信功能；核心功能不受影响。
  goto server
)

if not exist ".venv-wechatauto\Scripts\python.exe" (
  echo [1/3] 第一次准备微信环境...
  %PYCMD% -m venv .venv-wechatauto
  if errorlevel 1 goto python_fail
)
".venv-wechatauto\Scripts\python.exe" -c "import wechatauto" >nul 2>nul
if errorlevel 1 (
  echo [2/3] 安装微信依赖（第一次较慢，请稍等）...
  ".venv-wechatauto\Scripts\python.exe" -m pip install --upgrade pip >nul 2>nul
  ".venv-wechatauto\Scripts\python.exe" -m pip install -r requirements.txt
  if errorlevel 1 goto python_fail
)
goto server

:python_fail
echo [提示] 微信依赖没装好，跳过微信功能；核心功能不受影响。

:server
curl.exe -fsS -o nul http://127.0.0.1:8787/api/health >nul 2>nul
if not errorlevel 1 goto ready
echo [3/3] 启动月痕...
start "NORMA Server" cmd /k "node server.mjs"
for /l %%i in (1,1,30) do (
  curl.exe -fsS -o nul http://127.0.0.1:8787/api/health >nul 2>nul
  if not errorlevel 1 goto ready
  ping 127.0.0.1 -n 2 >nul
)
echo.
echo 启动超时。看 "NORMA Server" 窗口里的报错。
pause
exit /b 1

:ready
if not exist ".venv-wechatauto\Scripts\python.exe" goto open
curl.exe -fsS -o nul http://127.0.0.1:8791/health >nul 2>nul
if not errorlevel 1 goto watcher
start "NORMA WeChat DB" /min "%~dp08-微信数据桥（内部用）.cmd"
for /l %%i in (1,1,15) do (
  curl.exe -fsS -o nul http://127.0.0.1:8791/health >nul 2>nul
  if not errorlevel 1 goto watcher
  ping 127.0.0.1 -n 2 >nul
)
goto open

:watcher
if not exist "config.json" goto open
rem 微信已接通，顺手把「文件传输助手 → 月镜」的本地看门狗也开起来
start "NORMA Filehelper" /min cmd /k "node scripts\wechat-filehelper-local.mjs"

:open
if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" (
  start "" "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --new-window "http://127.0.0.1:8787"
) else (
  start "" "http://127.0.0.1:8787"
)
echo.
echo 已启动。浏览器里建立自己的账号即可使用。
echo 数据全部在本机 data/，不会上传到任何云端。
echo.
ping 127.0.0.1 -n 4 >nul
exit /b 0
