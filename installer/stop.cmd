@echo off
setlocal
set "NORMA_STOP_ROOT=%~dp0"
powershell -NoProfile -WindowStyle Hidden -Command "$root=[IO.Path]::GetFullPath($env:NORMA_STOP_ROOT).TrimEnd('\')+'\'; Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($root) -and $_.Name -in @('node.exe','python.exe','pythonw.exe') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
echo Agent stopped.
