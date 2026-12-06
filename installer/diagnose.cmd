@echo off
chcp 65001 >nul
cd /d "%~dp0"
"%~dp0runtime\node\node.exe" "%~dp0diagnose.mjs"
pause
