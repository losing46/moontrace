@echo off
rem norma-archive: incremental export + refresh digests (called by scheduled task)
cd /d "%~dp0"
"%~dp0..\.venv-wechatauto\Scripts\python.exe" "%~dp0norma_archive.py" export >> "%~dp0sync.log" 2>&1
"%~dp0..\.venv-wechatauto\Scripts\python.exe" "%~dp0norma_archive.py" digest >> "%~dp0sync.log" 2>&1
