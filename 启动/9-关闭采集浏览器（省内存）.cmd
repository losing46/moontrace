@echo off
chcp 65001 >nul
title 月痕 - 关闭采集浏览器
echo 正在关闭月痕专用的 Edge（可释放约 1.2 GB 内存）...
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process -Filter \"name='msedge.exe'\" | Where-Object { $_.CommandLine -like '*edge-profile*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
ping -n 4 127.0.0.1 >nul
powershell -NoProfile -ExecutionPolicy Bypass -Command "$n = (Get-CimInstance Win32_Process -Filter \"name='msedge.exe'\" | Where-Object { $_.CommandLine -like '*edge-profile*' } | Measure-Object).Count; if ($n -eq 0) { Write-Host '[OK] 已关闭' } else { Write-Host ('[警告] 还剩 ' + $n + ' 个进程') }"
echo.
echo 下次采集公文通前，请先双击「2-登录公文通（第一次用）.cmd」把浏览器打开。
echo.
pause
