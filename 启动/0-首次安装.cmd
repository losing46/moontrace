@echo off
chcp 65001 >nul
title NORMA - 首次安装检查
setlocal
cd /d "%~dp0.."

echo.
echo MOONTRACE / 月痕 · 首次安装检查
echo ==========================
echo.

echo [1/3] 检查 Node.js（必需）...
where node >nul 2>nul
if errorlevel 1 (
  echo   没找到 Node.js。
  echo   请先装 Node.js 20 或更新版本：https://nodejs.org/
  echo   装完重新双击本文件。
  echo.
  pause
  exit /b 1
)
for /f "delims=" %%v in ('node -v') do set "NODEV=%%v"
echo   Node %NODEV% OK

echo [2/3] 检查 Python 3.12（可选，只给“读微信”用）...
set "PYCMD="
py -3.12 -V >nul 2>nul && set "PYCMD=py -3.12"
if not defined PYCMD (
  python -c "import sys; raise SystemExit(0 if sys.version_info>=(3,12) else 1)" >nul 2>nul && set "PYCMD=python"
)
if not defined PYCMD goto :no_python

echo   找到 Python，准备微信桥环境（第一次会比较慢）...
if not exist ".venv-wechatauto\Scripts\python.exe" (
  %PYCMD% -m venv .venv-wechatauto
  if errorlevel 1 goto :python_fail
)
".venv-wechatauto\Scripts\python.exe" -c "import wechatauto" >nul 2>nul
if errorlevel 1 (
  ".venv-wechatauto\Scripts\python.exe" -m pip install --upgrade pip >nul 2>nul
  ".venv-wechatauto\Scripts\python.exe" -m pip install -r requirements.txt
  if errorlevel 1 goto :python_fail
)
echo   微信桥环境 OK
goto :edge

:no_python
echo   没找到 Python 3.12 —— 跳过“读微信”功能。
echo   月痕的核心功能（对话、日程、任务、月镜、月鸣）不受影响。
echo   想读微信时再装：https://www.python.org/downloads/ ，装完重跑本文件。
goto :edge

:python_fail
echo.
echo   微信桥依赖没装上（网络或版本问题）。
echo   不影响核心功能；想重试就检查网络后重新双击本文件。
echo.

:edge
echo [3/3] 检查 Edge（可选，只给“采集公文通”用）...
set "EDGE="
if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" set "EDGE=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if not defined EDGE if exist "C:\Program Files\Microsoft\Edge\Application\msedge.exe" set "EDGE=C:\Program Files\Microsoft\Edge\Application\msedge.exe"
if defined EDGE (
  echo   Edge OK
) else (
  echo   没找到 Edge。日常使用不受影响；公文通采集需要 Edge。
)

echo.
echo 检查完成。
echo 下一步：双击 启动\1-启动诺玛.cmd
echo.
pause
