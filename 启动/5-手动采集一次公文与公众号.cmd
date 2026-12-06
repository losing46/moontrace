@echo off
chcp 65001 >nul
title Noma - collect
"%~dp0..\.venv-wechatauto\Scripts\python.exe" "%~dp0..\wecom\collect.py" > "%~dp0..\wecom\collect.log" 2>&1
type "%~dp0..\wecom\collect.log"
echo.
echo ------------------------------------------------------------
echo Done. Noma has the new items.
pause >nul
