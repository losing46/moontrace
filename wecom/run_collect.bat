@echo off
setlocal
set "PY=%~dp0..\..\runtime\python\python.exe"
if not exist "%PY%" set "PY=%~dp0..\.venv-wechatauto\Scripts\python.exe"
if not exist "%PY%" exit /b 2
"%PY%" "%~dp0collect.py" >> "%~dp0collect.log" 2>&1
exit /b %errorlevel%
