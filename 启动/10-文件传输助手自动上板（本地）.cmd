@echo off
chcp 65001 >nul
title NORMA - 文件传输助手 → 月镜（本地）
cd /d "%~dp0.."

if not exist ".venv-wechatauto\Scripts\python.exe" (
  echo.
  echo 需要先准备微信环境：双击 启动\0-首次安装.cmd
  echo.
  pause
  exit /b 1
)
if not exist "config.json" (
  echo.
  echo 还没启动过月痕。请先双击 启动\1-启动诺玛.cmd 启动一次。
  echo.
  pause
  exit /b 1
)

echo.
echo 已启动：文件传输助手的新消息会自动贴进本机月镜。
echo 窗口保持最小化即可；关闭窗口 = 停止。
echo.
start "NORMA Filehelper" /min cmd /k "node scripts\wechat-filehelper-local.mjs"
exit /b 0
